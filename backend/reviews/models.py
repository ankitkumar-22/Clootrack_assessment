from django.db import models
from django.db.models.functions import Lower


class ImportBatch(models.Model):
    """One CSV upload. Its ``error`` holds a config/labeling error the UI should show."""

    filename = models.CharField(max_length=255, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    row_count = models.PositiveIntegerField(default=0)
    error = models.TextField(blank=True, default="")
    # True once the worker has run theme discovery over this upload's pending reviews.
    discovered = models.BooleanField(default=False)

    class Meta:
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.filename or 'upload'} ({self.row_count} rows)"


class Review(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "Pending"
        DONE = "done", "Done"
        FAILED = "failed", "Failed"

    external_id = models.CharField(max_length=100, unique=True)
    date = models.DateField(null=True, blank=True)
    city = models.CharField(max_length=100, blank=True, default="")
    platform = models.CharField(max_length=50, blank=True, default="")
    rating = models.PositiveSmallIntegerField(null=True, blank=True)
    text = models.TextField(blank=True, default="")
    batch = models.ForeignKey(
        ImportBatch, null=True, blank=True, on_delete=models.SET_NULL, related_name="reviews"
    )
    status = models.CharField(
        max_length=10, choices=Status.choices, default=Status.PENDING, db_index=True
    )
    attempts = models.PositiveSmallIntegerField(default=0)
    last_error = models.TextField(blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["external_id"]

    def __str__(self):
        return self.external_id


class Theme(models.Model):
    """A broad business area, discovered by the LLM (never a fixed list)."""

    name = models.CharField(max_length=100)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(Lower("name"), name="uniq_theme_name_ci"),
        ]

    def __str__(self):
        return self.name


class SubTheme(models.Model):
    """One specific issue inside a theme. Names are shared globally, so an existing
    sub-theme keeps its parent theme."""

    name = models.CharField(max_length=150)
    theme = models.ForeignKey(Theme, on_delete=models.CASCADE, related_name="sub_themes")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["name"]
        constraints = [
            models.UniqueConstraint(Lower("name"), name="uniq_subtheme_name_ci"),
        ]

    def __str__(self):
        return f"{self.name} ({self.theme.name})"


class ReviewLabel(models.Model):
    """One label per (review, theme). A done review with zero rows means NONE."""

    class Sentiment(models.TextChoices):
        POSITIVE = "positive", "Positive"
        NEGATIVE = "negative", "Negative"
        NEUTRAL = "neutral", "Neutral"

    review = models.ForeignKey(Review, on_delete=models.CASCADE, related_name="labels")
    theme = models.ForeignKey(Theme, on_delete=models.CASCADE, related_name="labels")
    sub_theme = models.ForeignKey(
        SubTheme, null=True, blank=True, on_delete=models.SET_NULL, related_name="labels"
    )
    sentiment = models.CharField(max_length=10, choices=Sentiment.choices)
    model = models.CharField(max_length=100, blank=True, default="")
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["review", "theme"], name="uniq_review_theme"),
        ]
        indexes = [
            models.Index(fields=["theme", "sentiment"], name="label_theme_sentiment_idx"),
        ]

    def __str__(self):
        return f"{self.review_id}: {self.theme.name} / {self.sentiment}"
