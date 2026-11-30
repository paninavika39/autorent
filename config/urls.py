from django.contrib import admin
from django.urls import include, path
from django.views.generic import TemplateView

from .views import healthz

urlpatterns = [
    path("admin/", admin.site.urls),
    path("healthz/", healthz, name="healthz"),
    path("privacy/", TemplateView.as_view(template_name="privacy.html"), name="privacy"),
    path("", include("rental.urls")),
]
