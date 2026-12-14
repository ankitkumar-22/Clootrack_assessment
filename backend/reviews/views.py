import csv
import io

from django.conf import settings
from django.db import connection
from django.db.models import Count, Prefetch, Q
from django.http import HttpResponse
from rest_framework.decorators import api_view
from rest_framework.response import Response

from . import insights
from .import_csv import CsvImportError, import_reviews
from .models import ImportBatch, Review, ReviewLabel


def _counts():
    return Review.objects.aggregate(
        total=Count("id"),
        processed=Count("id", filter=Q(status=Review.Status.DONE)),
        pending=Count("id", filter=Q(status=Review.Status.PENDING)),
        failed=Count("id", filter=Q(status=Review.Status.FAILED)),
    )


def _latest_error():
    return (
        ImportBatch.objects.exclude(error="")
        .order_by("-created_at")
        .values_list("error", flat=True)
        .first()
    )


@api_view(["GET"])
def health(request):
    connection.ensure_connection()
    return Response({"status": "ok", "llm_configured": settings.LLM_CONFIGURED})


@api_view(["POST"])
def import_csv(request):
    upload = request.FILES.get("file")
    if upload is None:
        return Response(
            {"error": "Send the CSV as a multipart field named 'file'."}, status=400
        )
    try:
        result = import_reviews(upload)
    except CsvImportError as exc:
        return Response({"error": str(exc)}, status=400)
    return Response(result, status=201)


@api_view(["GET"])
def status(request):
    counts = _counts()
    error = None
    if counts["pending"] and not settings.LLM_CONFIGURED:
        error = settings.NO_KEY_MESSAGE
    else:
        error = _latest_error()
    return Response(
        {
            **counts,
            "llm_configured": settings.LLM_CONFIGURED,
            "error": error,
        }
    )


@api_view(["GET"])
def export_labels(request):
    counts = _counts()
    total, processed = counts["total"], counts["processed"]
    pending, failed = counts["pending"], counts["failed"]

    if pending and not settings.LLM_CONFIGURED:
        return Response(
            {"error": settings.NO_KEY_MESSAGE, "processed": processed, "total": total},
            status=503,
        )
    if pending:
        error = _latest_error()
        if error:
            return Response(
                {"error": error, "processed": processed, "total": total}, status=503
            )
        return Response(
            {"processed": processed, "total": total, "pending": pending}, status=202
        )
    if total and failed / total > settings.MAX_EXPORT_FAILURE_RATIO:
        return Response(
            {
                "error": (
                    f"{failed} of {total} reviews could not be labeled "
                    f"({failed / total:.0%}). See /api/status."
                ),
                "processed": processed,
                "total": total,
            },
            status=503,
        )

    labels = ReviewLabel.objects.select_related("theme", "sub_theme").order_by("theme__name")
    reviews = (
        Review.objects.filter(status=Review.Status.DONE)
        .order_by("external_id")
        .prefetch_related(Prefetch("labels", queryset=labels))
    )
    output = io.StringIO()
    writer = csv.writer(output, lineterminator="\n")
    writer.writerow(["review_id", "theme", "sub_theme", "sentiment"])
    for review in reviews:
        review_labels = list(review.labels.all())
        if not review_labels:
            writer.writerow([review.external_id, "NONE", "NONE", "neutral"])
            continue
        for label in review_labels:
            writer.writerow(
                [
                    review.external_id,
                    label.theme.name,
                    label.sub_theme.name if label.sub_theme else "",
                    label.sentiment,
                ]
            )

    response = HttpResponse(output.getvalue(), content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = 'attachment; filename="labels.csv"'
    return response


@api_view(["GET"])
def summary(request):
    data = insights.summary(request.query_params)
    data["llm_configured"] = settings.LLM_CONFIGURED
    return Response(data)


@api_view(["GET"])
def reviews_list(request):
    return Response(insights.reviews_page(request.query_params))


@api_view(["GET"])
def changes(request):
    return Response(insights.changes(request.query_params))


@api_view(["POST"])
def retry_failed(request):
    requeued = Review.objects.filter(status=Review.Status.FAILED).update(
        status=Review.Status.PENDING, attempts=0, last_error=""
    )
    ImportBatch.objects.exclude(error="").update(error="")
    return Response({"requeued": requeued})
