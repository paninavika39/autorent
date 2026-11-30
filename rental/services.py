from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.utils import timezone

from .models import BLOCKING_STATUSES, Booking, Car


@transaction.atomic
def create_booking(*, user, car_id, start_date, end_date):
    # Serialize requests for one car before checking for overlapping bookings.
    car = Car.objects.select_for_update().filter(pk=car_id, is_active=True).first()
    if car is None:
        raise ValidationError("Этот автомобиль больше недоступен для бронирования.")
    if start_date < timezone.localdate():
        raise ValidationError("Дата получения уже прошла. Выберите новые даты.")
    if end_date <= start_date:
        raise ValidationError("Выберите дату возврата позже даты получения.")
    if Booking.objects.filter(car=car).overlapping(start_date, end_date).exists():
        raise ValidationError("Автомобиль уже занят в эти даты. Выберите другой период.")

    return Booking.objects.create(
        user=user,
        car=car,
        start_date=start_date,
        end_date=end_date,
        daily_price=car.daily_price,
        total_price=(end_date - start_date).days * car.daily_price,
        deposit=car.deposit,
    )


def change_booking_status(queryset, target_status):
    today = timezone.localdate()
    allowed = {
        Booking.Status.CONFIRMED: Q(status=Booking.Status.PENDING, end_date__gt=today),
        Booking.Status.CANCELLED: Q(status__in=BLOCKING_STATUSES),
        Booking.Status.COMPLETED: Q(status=Booking.Status.CONFIRMED, end_date__lte=today),
    }
    # Keep the status predicate on the row being updated, including when the
    # admin selection is filtered through a related model.
    selected_ids = queryset.order_by().values("pk")
    return Booking.objects.using(queryset.db).filter(pk__in=selected_ids).filter(allowed[target_status]).update(
        status=target_status,
        updated_at=timezone.now(),
    )
