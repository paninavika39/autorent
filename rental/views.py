from datetime import timedelta
from urllib.parse import urlencode

from django.contrib import messages
from django.contrib.auth import login
from django.contrib.auth.decorators import login_required
from django.contrib.auth.views import LoginView, RedirectURLMixin, redirect_to_login
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import Exists, OuterRef
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.cache import never_cache
from django.views.decorators.debug import sensitive_post_parameters
from django.views.decorators.http import require_http_methods, require_POST, require_safe
from django.views.generic import FormView

from .forms import CatalogueFilterForm, DateRangeForm, LoginForm, RegistrationForm
from .models import Booking, Car, User
from .services import change_booking_status, create_booking


def _catalog_context(query):
    filter_form = CatalogueFilterForm(query or None)
    cars = Car.objects.filter(is_active=True)
    active_category = ""
    booking_query = ""
    if filter_form.is_bound:
        filter_form.is_valid()
        active_category = filter_form.cleaned_data.get("category", "")
        if active_category:
            cars = cars.filter(category=active_category)
        start_date = filter_form.cleaned_data.get("start_date")
        end_date = filter_form.cleaned_data.get("end_date")
        if start_date and end_date:
            overlapping = Booking.objects.filter(car=OuterRef("pk")).overlapping(start_date, end_date)
            cars = cars.filter(~Exists(overlapping))
            booking_query = urlencode({"start_date": start_date, "end_date": end_date})

    categories = Car.Category.choices
    today = filter_form.today
    return {
        "cars": cars,
        "filter_form": filter_form,
        "booking_query": booking_query,
        "active_category": active_category,
        "categories": categories,
        "catalog_heading": dict(categories).get(active_category, "Автопарк"),
        "today": today,
        "today_query": urlencode({"start_date": today, "end_date": today + timedelta(days=1)}),
    }


@require_safe
def home(request):
    return render(request, "rental/home.html", _catalog_context(request.GET))


@require_safe
def catalog(request):
    return render(request, "rental/catalog.html", _catalog_context(request.GET))


@require_http_methods(["GET", "HEAD", "POST"])
def car_detail(request, slug):
    car = get_object_or_404(Car, slug=slug, is_active=True)
    if request.method == "POST":
        form = DateRangeForm(request.POST)
    else:
        query_dates = {key: request.GET[key] for key in ("start_date", "end_date") if key in request.GET}
        form = DateRangeForm(query_dates or None)

    days = quote = is_available = None
    if form.is_valid():
        start_date = form.cleaned_data["start_date"]
        end_date = form.cleaned_data["end_date"]
        days = (end_date - start_date).days
        quote = days * car.daily_price
        if request.method == "POST":
            if not request.user.is_authenticated:
                query = urlencode({"start_date": start_date, "end_date": end_date})
                return redirect_to_login(f"{car.get_absolute_url()}?{query}", reverse("rental:login"))
            try:
                booking = create_booking(user=request.user, car_id=car.pk, start_date=start_date, end_date=end_date)
            except ValidationError as error:
                form.add_error(None, error)
            else:
                messages.success(request, f"Бронь №{booking.pk} создана. Ожидайте подтверждения.")
                return redirect("rental:account")
        is_available = not Booking.objects.filter(car=car).overlapping(start_date, end_date).exists()

    return render(
        request,
        "rental/car_detail.html",
        {"car": car, "form": form, "days": days, "quote": quote, "is_available": is_available},
    )


class RentalLoginView(LoginView):
    template_name = "rental/login.html"
    authentication_form = LoginForm


@method_decorator([sensitive_post_parameters("password1", "password2"), never_cache], name="dispatch")
class RegisterView(RedirectURLMixin, FormView):
    template_name = "rental/register.html"
    form_class = RegistrationForm

    def get_default_redirect_url(self):
        return reverse("rental:account")

    def get_context_data(self, **kwargs):
        return super().get_context_data(next=self.get_redirect_url(), **kwargs)

    def form_valid(self, form):
        try:
            with transaction.atomic():
                user = form.save()
        except IntegrityError:
            if not User.objects.filter(email=form.cleaned_data["email"]).exists():
                raise
            form.add_error("email", "Аккаунт с этой электронной почтой уже существует.")
            return self.form_invalid(form)
        login(self.request, user)
        return super().form_valid(form)


@never_cache
@require_safe
@login_required
def account(request):
    bookings = request.user.bookings.select_related("car")
    return render(request, "rental/account.html", {"bookings": bookings})


@require_POST
@login_required
def cancel_booking(request, pk):
    booking = get_object_or_404(Booking, pk=pk, user=request.user)
    upcoming = Booking.objects.filter(pk=booking.pk, user=request.user, start_date__gt=timezone.localdate())
    if change_booking_status(upcoming, Booking.Status.CANCELLED):
        messages.success(request, f"Бронь №{booking.pk} отменена.")
    else:
        messages.warning(request, "Эту бронь уже нельзя отменить в личном кабинете.")
    return redirect("rental:account")
