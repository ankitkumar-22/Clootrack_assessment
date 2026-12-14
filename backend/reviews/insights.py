"""Read-side queries for the dashboard: summary, drill-down and "what changed"."""

import math
import re

from django.db.models import Count, F, Prefetch, Q
from django.db.models.functions import TruncMonth

from .models import Review, ReviewLabel

MONTH_RE = re.compile(r"^(\d{4})-(\d{2})$")
PAGE_SIZE = 20


def parse_month(value):
    match = MONTH_RE.match((value or "").strip())
    if not match:
        return None
    year, month = int(match.group(1)), int(match.group(2))
    if not 1 <= month <= 12:
        return None
    return year, month


def review_filter(params, prefix=""):
    """The one filter used by summary, drill-down and changes, so numbers agree."""
    q = Q()
    city = (params.get("city") or "").strip()
    platform = (params.get("platform") or "").strip()
    month = parse_month(params.get("month"))
    if city:
        q &= Q(**{f"{prefix}city__iexact": city})
    if platform:
        q &= Q(**{f"{prefix}platform__iexact": platform})
    if month:
        q &= Q(**{f"{prefix}date__year": month[0], f"{prefix}date__month": month[1]})
    return q


def _sentiment_annotations():
    return {
        "review_count": Count("review_id", distinct=True),
        "positive": Count("review_id", filter=Q(sentiment="positive"), distinct=True),
        "negative": Count("review_id", filter=Q(sentiment="negative"), distinct=True),
        "neutral": Count("review_id", filter=Q(sentiment="neutral"), distinct=True),
    }


def filter_options():
    cities = list(
        Review.objects.exclude(city="").values_list("city", flat=True).distinct().order_by("city")
    )
    platforms = list(
        Review.objects.exclude(platform="")
        .values_list("platform", flat=True)
        .distinct()
        .order_by("platform")
    )
    month_values = (
        Review.objects.exclude(date=None)
        .annotate(month=TruncMonth("date"))
        .values_list("month", flat=True)
        .distinct()
        .order_by("month")
    )
    months = sorted({f"{d.year:04d}-{d.month:02d}" for d in month_values if d})
    return {"cities": cities, "platforms": platforms, "months": months}


def summary(params):
    base_q = review_filter(params)
    reviews = Review.objects.filter(base_q)
    totals = reviews.aggregate(
        reviews=Count("id"),
        processed=Count("id", filter=Q(status=Review.Status.DONE)),
        pending=Count("id", filter=Q(status=Review.Status.PENDING)),
        failed=Count("id", filter=Q(status=Review.Status.FAILED)),
    )
    labels = ReviewLabel.objects.filter(review_filter(params, "review__"))
    sentiment = labels.aggregate(
        positive=Count("review_id", filter=Q(sentiment="positive"), distinct=True),
        negative=Count("review_id", filter=Q(sentiment="negative"), distinct=True),
        neutral=Count("review_id", filter=Q(sentiment="neutral"), distinct=True),
    )
    no_content = reviews.filter(status=Review.Status.DONE, labels__isnull=True).count()

    theme_rows = list(
        labels.values("theme__name").annotate(**_sentiment_annotations())
    )
    sub_rows = list(
        labels.filter(sub_theme__isnull=False)
        .values("theme__name", "sub_theme__name")
        .annotate(**_sentiment_annotations())
    )
    subs_by_theme = {}
    for row in sub_rows:
        theme_name = row.pop("theme__name")
        sub_name = row.pop("sub_theme__name")
        row["name"] = sub_name
        row["positive"] = row["positive"] or 0
        row["negative"] = row["negative"] or 0
        row["neutral"] = row["neutral"] or 0
        row["review_count"] = row["review_count"] or 0
        subs_by_theme.setdefault(theme_name, []).append(row)
    for rows in subs_by_theme.values():
        rows.sort(key=lambda r: (-r["negative"], -r["review_count"], r["name"]))

    themes = []
    for row in theme_rows:
        name = row.pop("theme__name")
        row["name"] = name
        for key in ("review_count", "positive", "negative", "neutral"):
            row[key] = row[key] or 0
        row["sub_themes"] = subs_by_theme.get(name, [])
        themes.append(row)
    themes.sort(key=lambda r: (-r["negative"], -r["review_count"], r["name"]))

    return {
        "totals": {
            **totals,
            "positive": sentiment["positive"] or 0,
            "negative": sentiment["negative"] or 0,
            "neutral": sentiment["neutral"] or 0,
            "no_content": no_content,
        },
        "themes": themes,
        "filters": filter_options(),
    }


def reviews_page(params):
    theme = (params.get("theme") or "").strip()
    sub_theme = (params.get("sub_theme") or "").strip()
    sentiment = (params.get("sentiment") or "").strip().lower()

    queryset = Review.objects.filter(status=Review.Status.DONE).filter(review_filter(params))
    if theme.upper() == "NONE":
        queryset = queryset.filter(labels__isnull=True)
    else:
        # One filter() call keeps theme, sub-theme and sentiment on the same label row.
        label_q = Q()
        if theme:
            label_q &= Q(labels__theme__name__iexact=theme)
        if sub_theme:
            label_q &= Q(labels__sub_theme__name__iexact=sub_theme)
        if sentiment in ReviewLabel.Sentiment.values:
            label_q &= Q(labels__sentiment=sentiment)
        if label_q:
            queryset = queryset.filter(label_q)

    queryset = queryset.distinct().order_by(F("date").desc(nulls_last=True), "external_id")
    try:
        page = max(1, int(params.get("page") or 1))
    except (TypeError, ValueError):
        page = 1
    total = queryset.count()
    pages = max(1, math.ceil(total / PAGE_SIZE))
    page = min(page, pages)

    label_qs = (
        ReviewLabel.objects.select_related("theme", "sub_theme").order_by("theme__name")
    )
    start = (page - 1) * PAGE_SIZE
    items = list(
        queryset.prefetch_related(Prefetch("labels", queryset=label_qs))[start:start + PAGE_SIZE]
    )
    return {
        "reviews": [
            {
                "review_id": review.external_id,
                "date": review.date.isoformat() if review.date else None,
                "city": review.city,
                "platform": review.platform,
                "rating": review.rating,
                "text": review.text,
                "labels": [
                    {
                        "theme": label.theme.name,
                        "sub_theme": label.sub_theme.name if label.sub_theme else None,
                        "sentiment": label.sentiment,
                    }
                    for label in review.labels.all()
                ],
            }
            for review in items
        ],
        "page": page,
        "pages": pages,
        "total": total,
        "page_size": PAGE_SIZE,
    }


def _fmt_month(year, month):
    return f"{year:04d}-{month:02d}"


def _month_stats(params, year, month):
    review_q = review_filter(params) & Q(date__year=year, date__month=month)
    labeled = (
        Review.objects.filter(review_q, labels__isnull=False).distinct().count()
    )
    negatives = (
        ReviewLabel.objects.filter(review_filter(params, "review__"))
        .filter(review__date__year=year, review__date__month=month)
        .values("theme__name")
        .annotate(negative=Count("review_id", filter=Q(sentiment="negative"), distinct=True))
    )
    return labeled, {row["theme__name"]: row["negative"] for row in negatives}


def changes(params):
    """Compare the latest month in the data with the month before it.

    Share = negative reviews about a theme / reviews with at least one label that month,
    in percentage points, so a busy month does not look worse just for having more reviews.
    """
    # Changes compare months, so only city/platform apply here.
    scoped = {"city": params.get("city"), "platform": params.get("platform")}
    month_values = (
        Review.objects.filter(review_filter(scoped))
        .exclude(date=None)
        .annotate(month=TruncMonth("date"))
        .values_list("month", flat=True)
        .distinct()
        .order_by("month")
    )
    months = sorted({(d.year, d.month) for d in month_values if d})
    if len(months) < 2:
        return {
            "has_comparison": False,
            "message": (
                "There is only one month of data, so there is nothing to compare."
                if months
                else "There are no dated reviews yet."
            ),
            "latest_month": _fmt_month(*months[-1]) if months else None,
            "previous_month": None,
            "latest_labeled": 0,
            "previous_labeled": 0,
            "rises": [],
            "falls": [],
        }

    prev_year, prev_month = months[-2]
    last_year, last_month = months[-1]
    prev_total, prev_neg = _month_stats(scoped, prev_year, prev_month)
    last_total, last_neg = _month_stats(scoped, last_year, last_month)

    rows = []
    for theme_name in sorted(set(prev_neg) | set(last_neg)):
        prev_share = (prev_neg.get(theme_name, 0) / prev_total * 100) if prev_total else 0.0
        last_share = (last_neg.get(theme_name, 0) / last_total * 100) if last_total else 0.0
        rows.append(
            {
                "theme": theme_name,
                "previous_share": round(prev_share, 1),
                "latest_share": round(last_share, 1),
                "delta_pp": round(last_share - prev_share, 1),
                "previous_negative": prev_neg.get(theme_name, 0),
                "latest_negative": last_neg.get(theme_name, 0),
            }
        )
    rows.sort(key=lambda r: (-r["delta_pp"], r["theme"]))
    rises = [r for r in rows if r["delta_pp"] > 0][:5]
    falls = sorted([r for r in rows if r["delta_pp"] < 0], key=lambda r: (r["delta_pp"], r["theme"]))[:5]
    return {
        "has_comparison": True,
        "latest_month": _fmt_month(last_year, last_month),
        "previous_month": _fmt_month(prev_year, prev_month),
        "latest_labeled": last_total,
        "previous_labeled": prev_total,
        "rises": rises,
        "falls": falls,
    }
