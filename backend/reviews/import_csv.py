import csv
import io
from datetime import date, datetime

from django.db import transaction

from .models import ImportBatch, Review

REQUIRED_COLUMNS = {"review_id", "date", "city", "platform", "rating", "review_text"}
MAX_ROWS = 1000


class CsvImportError(Exception):
    """The file itself is unusable (missing columns, too many rows)."""


def _parse_date(value):
    value = (value or "").strip()
    if not value:
        return None
    try:
        return date.fromisoformat(value)
    except ValueError:
        pass
    try:
        return datetime.fromisoformat(value).date()
    except ValueError:
        return None


def _parse_rating(value):
    value = (value or "").strip()
    if not value:
        return None
    try:
        rating = int(value)
    except ValueError:
        return None
    return rating if 1 <= rating <= 5 else None


def _read_rows(upload):
    try:
        text = upload.read().decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise CsvImportError("The file must be UTF-8 encoded CSV.") from exc

    reader = csv.reader(io.StringIO(text))
    header = next(reader, None)
    if header is None:
        raise CsvImportError("The file is empty.")
    columns = [name.strip().lower() for name in header]
    if len(columns) != len(set(columns)):
        raise CsvImportError("The CSV has duplicate column names.")
    missing = REQUIRED_COLUMNS - set(columns)
    if missing:
        raise CsvImportError(
            "Missing required column(s): " + ", ".join(sorted(missing))
            + ". Expected: review_id, date, city, platform, rating, review_text."
        )

    rows = []
    for raw in reader:
        if not any(cell.strip() for cell in raw):
            continue
        rows.append({columns[i]: (raw[i] if i < len(raw) else "") for i in range(len(columns))})
    if len(rows) > MAX_ROWS:
        raise CsvImportError(f"The file has {len(rows)} rows; at most {MAX_ROWS} are allowed.")
    return rows


@transaction.atomic
def import_reviews(upload):
    rows = _read_rows(upload)
    filename = (getattr(upload, "name", "") or "")[:255]
    batch = ImportBatch.objects.create(filename=filename, row_count=len(rows))

    imported = updated = skipped = 0
    problems = []
    for index, row in enumerate(rows, start=2):
        external_id = (row.get("review_id") or "").strip()
        if not external_id:
            # Without an id we cannot upsert or export the row; keep the rest of the file.
            skipped += 1
            if len(problems) < 5:
                problems.append(f"row {index}: missing review_id")
            continue
        text = row.get("review_text") or ""
        fields = {
            "date": _parse_date(row.get("date")),
            "city": (row.get("city") or "").strip(),
            "platform": (row.get("platform") or "").strip(),
            "rating": _parse_rating(row.get("rating")),
            "text": text,
            "batch": batch,
        }
        existing = Review.objects.filter(external_id=external_id).first()
        if existing is None:
            Review.objects.create(external_id=external_id, **fields)
            imported += 1
        else:
            if existing.text != text:
                # The old labels described old text; re-label from scratch.
                existing.labels.all().delete()
                fields.update(status=Review.Status.PENDING, attempts=0, last_error="")
            for name, value in fields.items():
                setattr(existing, name, value)
            existing.save()
            updated += 1

    return {
        "batch_id": batch.id,
        "rows": len(rows),
        "imported": imported,
        "updated": updated,
        "skipped": skipped,
        "warnings": problems,
    }
