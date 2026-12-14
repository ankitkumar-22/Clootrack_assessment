import time
import traceback

from django.conf import settings
from django.core.management.base import BaseCommand
from django.db import OperationalError, connection, transaction
from django.db.models import Q

from reviews import llm
from reviews.models import ImportBatch, Review, ReviewLabel, SubTheme, Theme


def clean_name(value, max_length):
    if value is None:
        return ""
    return " ".join(str(value).split()).strip()[:max_length]


def get_theme(name):
    name = clean_name(name, 100)
    if not name:
        return None
    theme = Theme.objects.filter(name__iexact=name).first()
    if theme:
        return theme
    return Theme.objects.create(name=name)


def get_sub_theme(name, theme):
    """Existing sub-theme names keep their parent theme."""
    name = clean_name(name, 150)
    if not name:
        return None
    sub_theme = SubTheme.objects.filter(name__iexact=name).select_related("theme").first()
    if sub_theme:
        return sub_theme
    return SubTheme.objects.create(name=name, theme=theme)


class Command(BaseCommand):
    help = "Label pending reviews in the background. Run exactly one worker."

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.backoff = 2

    def add_arguments(self, parser):
        parser.add_argument(
            "--once", action="store_true", help="Run a single pass and exit (for debugging)."
        )

    def handle(self, *args, **options):
        self.wait_for_tables()
        self.stdout.write("worker: ready")
        once = options["once"]
        while True:
            try:
                worked = self.tick()
            except llm.ConfigError as exc:
                self.save_batch_error(str(exc))
                self.stderr.write(f"worker: config error: {exc} (retrying in 30s)")
                time.sleep(30)
                continue
            except llm.TransientError as exc:
                self.stderr.write(
                    f"worker: transient error: {exc} (retrying in {self.backoff}s)"
                )
                time.sleep(self.backoff)
                self.backoff = min(self.backoff * 2, 60)
                continue
            except llm.OutputError as exc:
                self.stderr.write(f"worker: unusable output: {exc}")
                time.sleep(self.backoff)
                self.backoff = min(self.backoff * 2, 60)
                continue
            except Exception:
                self.stderr.write("worker: unexpected error\n" + traceback.format_exc())
                time.sleep(5)
                continue

            self.backoff = 2
            if worked:
                self.clear_batch_errors()
            if once:
                return
            if not worked:
                time.sleep(2)

    def wait_for_tables(self):
        while True:
            try:
                if "reviews_review" in connection.introspection.table_names():
                    return
            except OperationalError:
                pass
            self.stdout.write("worker: waiting for database tables...")
            time.sleep(5)

    def tick(self):
        if not settings.LLM_CONFIGURED:
            return False
        pending = Review.objects.filter(status=Review.Status.PENDING)
        if not pending.exists():
            return False

        # Discovery runs once per upload wave, over all pending texts, so every batch
        # starts from the same vocabulary and new topics still get found and named.
        undiscovered = pending.filter(
            Q(batch__discovered=False) | Q(batch__isnull=True)
        )
        if undiscovered.exists():
            reviews = list(pending.order_by("id")[:1000])
            self.discover(reviews)
            batch_ids = pending.exclude(batch__isnull=True).values_list("batch_id", flat=True)
            ImportBatch.objects.filter(id__in=list(batch_ids)).update(discovered=True)
            return True

        reviews = self.next_batch()
        if not reviews:
            return False
        self.label(reviews)
        return True

    def next_batch(self):
        size = settings.LABEL_BATCH_SIZE
        if Review.objects.filter(status=Review.Status.PENDING, attempts__gt=0).exists():
            # Bad output: retry the missing reviews in half-size batches.
            size = max(1, size // 2)
        return list(
            Review.objects.filter(status=Review.Status.PENDING)
            .order_by("attempts", "id")[:size]
        )

    def discover(self, reviews):
        data = llm.discover(reviews)
        themes = data.get("themes")
        if not isinstance(themes, list):
            raise llm.OutputError("Discovery output had no themes list.")
        with transaction.atomic():
            for entry in themes:
                if not isinstance(entry, dict):
                    continue
                theme = get_theme(entry.get("theme"))
                if theme is None:
                    continue
                for sub_name in entry.get("sub_themes") or []:
                    get_sub_theme(sub_name, theme)
        self.stdout.write(f"worker: discovery proposed {len(themes)} theme(s)")

    def label(self, reviews):
        vocabulary = [
            (theme.name, list(theme.sub_themes.values_list("name", flat=True)))
            for theme in Theme.objects.prefetch_related("sub_themes").order_by("name")
        ]
        try:
            data = llm.label(reviews, vocabulary)
        except llm.OutputError:
            # A malformed reply is bad output for every review in this batch:
            # fall through with no entries so each review's attempt is counted.
            data = {}
        entries = data.get("reviews")
        if not isinstance(entries, list):
            entries = []

        by_id = {review.external_id: review for review in reviews}
        parsed_by_id = {}
        seen = set()
        for entry in entries:
            if not isinstance(entry, dict):
                continue
            review_id = entry.get("review_id")
            if not isinstance(review_id, str) or review_id not in by_id or review_id in seen:
                continue
            raw_labels = entry.get("labels")
            if not isinstance(raw_labels, list):
                continue
            parsed = []
            valid = True
            for raw in raw_labels:
                if not isinstance(raw, dict):
                    valid = False
                    break
                theme_name = clean_name(raw.get("theme"), 100)
                sub_name = clean_name(raw.get("sub_theme"), 150)
                sentiment = str(raw.get("sentiment", "")).strip().lower()
                if not theme_name or sentiment not in ReviewLabel.Sentiment.values:
                    valid = False
                    break
                parsed.append((theme_name, sub_name, sentiment))
            if not valid:
                continue
            seen.add(review_id)
            # One label per theme, case-insensitive: the first one wins.
            deduped = {}
            for item in parsed:
                deduped.setdefault(item[0].lower(), item)
            parsed_by_id[review_id] = list(deduped.values())

        missing = [review for review in reviews if review.external_id not in seen]
        with transaction.atomic():
            for review_id, labels in parsed_by_id.items():
                self.save_labels(by_id[review_id], labels)
            for review in missing:
                self.mark_attempt(review)
        if missing:
            self.stdout.write(
                f"worker: labeled {len(parsed_by_id)}, retrying {len(missing)}"
            )

    def save_labels(self, review, labels):
        ReviewLabel.objects.filter(review=review).delete()
        rows = []
        for theme_name, sub_name, sentiment in labels:
            theme = get_theme(theme_name)
            if theme is None:
                continue
            sub_theme = get_sub_theme(sub_name, theme) if sub_name else None
            if sub_theme is not None:
                theme = sub_theme.theme
            rows.append(
                ReviewLabel(
                    review=review,
                    theme=theme,
                    sub_theme=sub_theme,
                    sentiment=sentiment,
                    model=settings.LLM_MODEL,
                )
            )
        ReviewLabel.objects.bulk_create(rows)
        review.status = Review.Status.DONE
        review.last_error = ""
        review.save(update_fields=["status", "last_error", "updated_at"])

    def mark_attempt(self, review):
        review.attempts += 1
        review.last_error = "The model did not return a usable label for this review."
        if review.attempts >= settings.MAX_LABEL_ATTEMPTS:
            review.status = Review.Status.FAILED
            review.last_error = f"Gave up after {review.attempts} attempts."
        review.save(update_fields=["attempts", "status", "last_error", "updated_at"])

    def save_batch_error(self, message):
        batch_ids = (
            Review.objects.filter(status=Review.Status.PENDING)
            .exclude(batch__isnull=True)
            .values_list("batch_id", flat=True)
            .distinct()
        )
        if batch_ids:
            ImportBatch.objects.filter(id__in=batch_ids).update(error=message)

    def clear_batch_errors(self):
        ImportBatch.objects.exclude(error="").update(error="")
