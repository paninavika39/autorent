from django.conf import settings
from django.urls import reverse


def rental_site(request):
    site = settings.RENTAL_SITE
    return {"rental_site": {**site, "privacy_url": site["privacy_url"] or reverse("privacy")}}
