from datetime import date
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from . import llm
from .management.commands.run_worker import Command
from .models import ImportBatch, Review, ReviewLabel, SubTheme, Theme

HEADER = "review_id,date,city,platform,rating,review_text\n"


def csv_file(body, encoding="utf-8", name="reviews.csv"):
    return SimpleUploadedFile(name, body.encode(encoding), content_type="text/csv")


class ImportTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def test_valid_file_imports_rows(self):
        body = HEADER + 'R-1,2026-07-20,Pune,android,1,"Late delivery"\nR-2,2026-08-01,Delhi,ios,5,"Great food"\n'
        response = self.client.post("/api/import", {"file": csv_file(body)})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["imported"], 2)
        review = Review.objects.get(external_id="R-1")
        self.assertEqual(review.date, date(2026, 7, 20))
        self.assertEqual(review.city, "Pune")
        self.assertEqual(review.platform, "android")
        self.assertEqual(review.rating, 1)
        self.assertEqual(review.status, Review.Status.PENDING)

    def test_missing_column_is_rejected(self):
        body = "review_id,date,city,platform,review_text\nR-1,2026-07-20,Pune,android,hi\n"
        response = self.client.post("/api/import", {"file": csv_file(body)})
        self.assertEqual(response.status_code, 400)
        self.assertIn("rating", response.data["error"])
        self.assertEqual(Review.objects.count(), 0)

    def test_bad_date_and_rating_become_null_but_row_is_kept(self):
        body = HEADER + 'R-1,not-a-date,Pune,android,9,"still here"\n'
        response = self.client.post("/api/import", {"file": csv_file(body)})
        self.assertEqual(response.status_code, 201)
        review = Review.objects.get(external_id="R-1")
        self.assertIsNone(review.date)
        self.assertIsNone(review.rating)
        self.assertEqual(review.text, "still here")

    def test_bom_and_unicode_text_are_handled(self):
        body = HEADER + 'R-1,2026-07-20,Mumbai,android,2,खाना ठंडा था 👍\n'
        response = self.client.post("/api/import", {"file": csv_file(body, encoding="utf-8-sig")})
        self.assertEqual(response.status_code, 201)
        review = Review.objects.get(external_id="R-1")
        self.assertEqual(review.text, "खाना ठंडा था 👍")
        self.assertEqual(review.city, "Mumbai")

    def test_reupload_keeps_labels_if_text_same_and_resets_if_text_changed(self):
        body = HEADER + 'R-1,2026-07-20,Pune,android,1,"old text"\n'
        self.client.post("/api/import", {"file": csv_file(body)})
        review = Review.objects.get(external_id="R-1")
        theme = Theme.objects.create(name="Delivery")
        ReviewLabel.objects.create(review=review, theme=theme, sentiment="negative")
        review.status = Review.Status.DONE
        review.save()

        same = self.client.post("/api/import", {"file": csv_file(body)})
        self.assertEqual(same.data["updated"], 1)
        review.refresh_from_db()
        self.assertEqual(review.status, Review.Status.DONE)
        self.assertEqual(review.labels.count(), 1)

        changed_body = HEADER + 'R-1,2026-07-20,Pune,android,1,"new text"\n'
        self.client.post("/api/import", {"file": csv_file(changed_body)})
        review.refresh_from_db()
        self.assertEqual(review.status, Review.Status.PENDING)
        self.assertEqual(review.text, "new text")
        self.assertEqual(review.labels.count(), 0)
        self.assertEqual(Review.objects.count(), 1)


class ExportTests(TestCase):
    def setUp(self):
        self.client = APIClient()

    def _upload(self, n=1):
        rows = "".join(f'R-{i},2026-07-20,Pune,android,1,"text {i}"\n' for i in range(1, n + 1))
        response = self.client.post("/api/import", {"file": csv_file(HEADER + rows)})
        self.assertEqual(response.status_code, 201)

    @override_settings(LLM_CONFIGURED=True)
    def test_202_while_pending_then_200_with_exact_shape(self):
        self._upload(3)
        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 202)
        self.assertEqual(response.data["processed"], 0)
        self.assertEqual(response.data["total"], 3)

        delivery = Theme.objects.create(name="Delivery")
        food = Theme.objects.create(name="Food Quality")
        late = SubTheme.objects.create(name="Delivery Time", theme=delivery)
        taste = SubTheme.objects.create(name="Taste", theme=food)
        r1, r2, r3 = list(Review.objects.order_by("external_id"))
        ReviewLabel.objects.create(review=r1, theme=delivery, sub_theme=late, sentiment="negative")
        ReviewLabel.objects.create(review=r1, theme=food, sub_theme=taste, sentiment="positive")
        ReviewLabel.objects.create(review=r2, theme=delivery, sub_theme=late, sentiment="positive")
        for review in (r1, r2, r3):
            review.status = Review.Status.DONE
            review.save()

        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 200)
        lines = response.content.decode("utf-8").splitlines()
        self.assertEqual(lines[0], "review_id,theme,sub_theme,sentiment")
        self.assertIn("R-1,Delivery,Delivery Time,negative", lines)
        self.assertIn("R-1,Food Quality,Taste,positive", lines)
        self.assertIn("R-2,Delivery,Delivery Time,positive", lines)
        self.assertIn("R-3,NONE,NONE,neutral", lines)
        self.assertEqual(len(lines), 5)

    @override_settings(LLM_CONFIGURED=False)
    def test_no_key_gives_non_200(self):
        self._upload(1)
        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 503)
        self.assertIn("GEMINI_API_KEY", response.data["error"])

    @override_settings(LLM_CONFIGURED=True)
    def test_empty_database_is_header_only(self):
        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.content.decode("utf-8"), "review_id,theme,sub_theme,sentiment\n")

    @override_settings(LLM_CONFIGURED=True)
    def test_too_many_failed_reviews_gives_503(self):
        self._upload(2)
        r1, r2 = list(Review.objects.order_by("external_id"))
        r1.status = Review.Status.DONE
        r1.save()
        r2.status = Review.Status.FAILED
        r2.save()
        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 503)

    @override_settings(LLM_CONFIGURED=True)
    def test_failed_review_is_omitted_never_exported_as_none(self):
        self._upload(21)
        reviews = list(Review.objects.order_by("external_id"))
        for review in reviews:
            review.status = Review.Status.DONE
            review.save()
        reviews[-1].status = Review.Status.FAILED
        reviews[-1].save()
        response = self.client.get("/api/export/labels.csv")
        self.assertEqual(response.status_code, 200)
        body = response.content.decode("utf-8")
        self.assertNotIn(reviews[-1].external_id, body)
        self.assertIn(f"{reviews[0].external_id},NONE,NONE,neutral", body)


class LabelingTests(TestCase):
    def setUp(self):
        self.cmd = Command()

    def _review(self, external_id, text="the food was cold"):
        return Review.objects.create(external_id=external_id, text=text)

    def test_missing_id_is_retried_and_fails_after_three_attempts(self):
        r1 = self._review("R-1")
        r2 = self._review("R-2")
        output = {
            "reviews": [
                {
                    "review_id": "R-1",
                    "labels": [
                        {"theme": "Food Quality", "sub_theme": "Temperature", "sentiment": "negative"}
                    ],
                }
            ]
        }
        with patch("reviews.llm.label", return_value=output):
            self.cmd.label([r1, r2])
            r1.refresh_from_db()
            r2.refresh_from_db()
            self.assertEqual(r1.status, Review.Status.DONE)
            self.assertEqual(r2.status, Review.Status.PENDING)
            self.assertEqual(r2.attempts, 1)

            self.cmd.label([r2])
            self.cmd.label([r2])
        r2.refresh_from_db()
        self.assertEqual(r2.status, Review.Status.FAILED)
        self.assertEqual(r2.labels.count(), 0)
        self.assertEqual(ReviewLabel.objects.filter(review=r2).count(), 0)

    def test_new_theme_created_once_even_with_different_case(self):
        r1, r2 = self._review("R-1"), self._review("R-2")
        output = {
            "reviews": [
                {
                    "review_id": "R-1",
                    "labels": [
                        {"theme": "Delivery", "sub_theme": "Late", "sentiment": "negative"}
                    ],
                },
                {
                    "review_id": "R-2",
                    "labels": [
                        {"theme": "delivery", "sub_theme": "late", "sentiment": "negative"}
                    ],
                },
            ]
        }
        with patch("reviews.llm.label", return_value=output):
            self.cmd.label([r1, r2])
        self.assertEqual(Theme.objects.count(), 1)
        self.assertEqual(SubTheme.objects.count(), 1)
        self.assertEqual(ReviewLabel.objects.count(), 2)

    def test_two_sub_themes_under_one_theme(self):
        r1, r2 = self._review("R-1"), self._review("R-2")
        output = {
            "reviews": [
                {
                    "review_id": "R-1",
                    "labels": [
                        {"theme": "Delivery", "sub_theme": "Late", "sentiment": "negative"},
                        # Same review, same theme again: dropped (one label per review, theme).
                        {"theme": "delivery", "sub_theme": "Wrong sub-theme", "sentiment": "positive"},
                    ],
                },
                {
                    "review_id": "R-2",
                    "labels": [
                        {"theme": "delivery", "sub_theme": "Rude Rider", "sentiment": "negative"},
                    ],
                },
            ]
        }
        with patch("reviews.llm.label", return_value=output):
            self.cmd.label([r1, r2])
        theme = Theme.objects.get()
        self.assertEqual(
            sorted(theme.sub_themes.values_list("name", flat=True)), ["Late", "Rude Rider"]
        )
        self.assertEqual(r1.labels.count(), 1)
        self.assertEqual(r1.labels.get().sub_theme.name, "Late")

    def test_existing_sub_theme_keeps_its_parent_theme(self):
        delivery = Theme.objects.create(name="Delivery")
        support = Theme.objects.create(name="Customer Support")
        sub = SubTheme.objects.create(name="Delivery Time", theme=delivery)
        r1 = self._review("R-1")
        output = {
            "reviews": [
                {
                    "review_id": "R-1",
                    "labels": [
                        {
                            "theme": "Customer Support",
                            "sub_theme": "delivery time",
                            "sentiment": "negative",
                        }
                    ],
                }
            ]
        }
        with patch("reviews.llm.label", return_value=output):
            self.cmd.label([r1])
        label = ReviewLabel.objects.get(review=r1)
        self.assertEqual(label.sub_theme_id, sub.id)
        self.assertEqual(label.theme_id, delivery.id)
        self.assertFalse(support.labels.exists())

    def test_malformed_output_counts_attempts_and_fails_after_three(self):
        r1 = self._review("R-1")
        with patch("reviews.llm.label", side_effect=llm.OutputError("bad json")):
            self.cmd.label([r1])
            r1.refresh_from_db()
            self.assertEqual(r1.status, Review.Status.PENDING)
            self.assertEqual(r1.attempts, 1)
            self.cmd.label([r1])
            self.cmd.label([r1])
        r1.refresh_from_db()
        self.assertEqual(r1.status, Review.Status.FAILED)
        self.assertEqual(r1.labels.count(), 0)

    def test_gibberish_gets_done_with_no_labels(self):
        r1 = self._review("R-1", text="👍")
        with patch("reviews.llm.label", return_value={"reviews": [{"review_id": "R-1", "labels": []}]}):
            self.cmd.label([r1])
        r1.refresh_from_db()
        self.assertEqual(r1.status, Review.Status.DONE)
        self.assertEqual(r1.labels.count(), 0)


class InsightsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        batch = ImportBatch.objects.create(filename="x.csv", row_count=5)
        reviews = [
            Review.objects.create(
                external_id="R-1", date=date(2026, 7, 10), city="Pune",
                platform="android", text="t1", batch=batch, status=Review.Status.DONE,
            ),
            Review.objects.create(
                external_id="R-2", date=date(2026, 8, 10), city="Pune",
                platform="android", text="t2", batch=batch, status=Review.Status.DONE,
            ),
            Review.objects.create(
                external_id="R-3", date=date(2026, 8, 11), city="Pune",
                platform="ios", text="t3", batch=batch, status=Review.Status.DONE,
            ),
            Review.objects.create(
                external_id="R-4", date=date(2026, 9, 10), city="Pune",
                platform="android", text="t4", batch=batch, status=Review.Status.DONE,
            ),
            Review.objects.create(
                external_id="R-5", date=date(2026, 9, 12), city="Delhi",
                platform="android", text="t5", batch=batch, status=Review.Status.DONE,
            ),
        ]
        delivery = Theme.objects.create(name="Delivery")
        food = Theme.objects.create(name="Food Quality")
        late = SubTheme.objects.create(name="Late", theme=delivery)
        taste = SubTheme.objects.create(name="Taste", theme=food)
        ReviewLabel.objects.create(review=reviews[0], theme=delivery, sub_theme=late, sentiment="negative")
        ReviewLabel.objects.create(review=reviews[1], theme=delivery, sub_theme=late, sentiment="negative")
        ReviewLabel.objects.create(review=reviews[1], theme=food, sub_theme=taste, sentiment="positive")
        ReviewLabel.objects.create(review=reviews[2], theme=food, sub_theme=taste, sentiment="negative")
        ReviewLabel.objects.create(review=reviews[3], theme=food, sub_theme=taste, sentiment="negative")
        # reviews[4] is done with no labels = NONE

    def test_summary_and_drilldown_agree_with_filters(self):
        summary = self.client.get("/api/summary", {"city": "Pune"}).data
        self.assertEqual(summary["totals"]["reviews"], 4)
        for theme in summary["themes"]:
            drill = self.client.get(
                "/api/reviews", {"theme": theme["name"], "city": "Pune"}
            ).data
            self.assertEqual(drill["total"], theme["review_count"])

    def test_summary_counts_distinct_reviews_and_splits_sentiment(self):
        data = self.client.get("/api/summary").data
        self.assertEqual(data["totals"]["reviews"], 5)
        self.assertEqual(data["totals"]["no_content"], 1)
        delivery = next(t for t in data["themes"] if t["name"] == "Delivery")
        self.assertEqual(delivery["review_count"], 2)
        self.assertEqual(delivery["negative"], 2)
        self.assertEqual(delivery["positive"], 0)

    def test_drilldown_theme_and_sentiment_must_match_same_label(self):
        # R-2 has a negative Delivery label and a positive Food label.
        response = self.client.get(
            "/api/reviews", {"theme": "Food Quality", "sentiment": "negative"}
        )
        self.assertEqual(
            sorted(r["review_id"] for r in response.data["reviews"]), ["R-3", "R-4"]
        )
        response = self.client.get(
            "/api/reviews", {"theme": "Delivery", "sentiment": "positive"}
        )
        self.assertEqual(response.data["total"], 0)

    def test_changes_compares_latest_two_months_by_share(self):
        data = self.client.get("/api/changes", {"city": "Pune"}).data
        self.assertTrue(data["has_comparison"])
        self.assertEqual(data["latest_month"], "2026-09")
        self.assertEqual(data["previous_month"], "2026-08")
        self.assertEqual(data["previous_labeled"], 2)
        self.assertEqual(data["latest_labeled"], 1)
        # August: Delivery 1/2 = 50%, Food 1/2 = 50%. September: Delivery 0/1, Food 1/1.
        self.assertEqual(data["rises"][0]["theme"], "Food Quality")
        self.assertEqual(data["rises"][0]["delta_pp"], 50.0)
        self.assertEqual(data["falls"][0]["theme"], "Delivery")
        self.assertEqual(data["falls"][0]["delta_pp"], -50.0)

    def test_changes_with_one_month_says_nothing_to_compare(self):
        data = self.client.get("/api/changes", {"city": "Delhi"}).data
        self.assertFalse(data["has_comparison"])
        self.assertIn("one month", data["message"])
