from django.urls import path

from . import views

urlpatterns = [
    path("health", views.health),
    path("import", views.import_csv),
    path("export/labels.csv", views.export_labels),
    path("status", views.status),
    path("summary", views.summary),
    path("reviews", views.reviews_list),
    path("changes", views.changes),
    path("retry", views.retry_failed),
]
