import re

from django.contrib.auth.base_user import BaseUserManager
from django.contrib.auth.models import AbstractUser
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator, RegexValidator, URLValidator
from django.db import models
from django.db.models import F, Q
from django.templatetags.static import static
from django.urls import reverse
from django.utils import timezone


def validate_phone(value):
    digits = re.sub(r"[^0-9]", "", value)
    if not re.fullmatch(r"\+?[0-9() .-]+", value) or not 7 <= len(digits) <= 15:
        raise ValidationError("Введите номер телефона с 7–15 цифрами.", code="invalid_phone")


validate_local_image_path = RegexValidator(
    r"\A(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:avif|gif|jpe?g|png|webp)\Z",
    "Укажите относительный путь к изображению.",
    flags=re.IGNORECASE,
)


class UserManager(BaseUserManager):
    use_in_migrations = True

    @classmethod
    def normalize_email(cls, email):
        return super().normalize_email(email).lower()

    def get_by_natural_key(self, email):
        return super().get_by_natural_key(self.normalize_email(email))

    async def aget_by_natural_key(self, email):
        return await super().aget_by_natural_key(self.normalize_email(email))

    def create_user(self, email, password=None, **extra_fields):
        if not email:
            raise ValueError("Для аккаунта нужен адрес электронной почты.")
        extra_fields.setdefault("is_staff", False)
        extra_fields.setdefault("is_superuser", False)
        user = self.model(email=self.normalize_email(email), **extra_fields)
        user.set_password(password)
        user.save(using=self._db)
        return user

    def create_superuser(self, email, password=None, **extra_fields):
        extra_fields.setdefault("is_staff", True)
        extra_fields.setdefault("is_superuser", True)
        if extra_fields["is_staff"] is not True or extra_fields["is_superuser"] is not True:
            raise ValueError("У администратора должны быть права суперпользователя и доступ в админку.")
        return self.create_user(email, password, **extra_fields)


class User(AbstractUser):
    username = None
    first_name = None
    last_name = None
    name = models.CharField("имя", max_length=120)
    email = models.EmailField("электронная почта", unique=True)
    phone = models.CharField("телефон", max_length=24, validators=[validate_phone])

    objects = UserManager()

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = ["name", "phone"]

    def save(self, *args, **kwargs):
        self.email = User.objects.normalize_email(self.email)
        return super().save(*args, **kwargs)

    def get_full_name(self):
        return self.name

    def get_short_name(self):
        return self.name.split(maxsplit=1)[0] if self.name.strip() else self.email


class Car(models.Model):
    class Category(models.TextChoices):
        ECONOMY = "economy", "Эконом"
        COMFORT = "comfort", "Комфорт"
        CROSSOVER = "crossover", "Кроссоверы"

    class Transmission(models.TextChoices):
        AUTOMATIC = "automatic", "Автомат"
        MANUAL = "manual", "Механика"

    class Fuel(models.TextChoices):
        PETROL = "petrol", "Бензин"
        DIESEL = "diesel", "Дизель"
        HYBRID = "hybrid", "Гибрид"
        ELECTRIC = "electric", "Электро"

    name = models.CharField("название", max_length=120)
    slug = models.SlugField("адрес в каталоге", max_length=120, unique=True)
    category = models.CharField("класс", max_length=16, choices=Category.choices)
    transmission = models.CharField("коробка передач", max_length=16, choices=Transmission.choices)
    fuel = models.CharField("топливо", max_length=16, choices=Fuel.choices)
    seats = models.PositiveSmallIntegerField("число мест", validators=[MinValueValidator(1)], default=5)
    daily_price = models.PositiveIntegerField("цена за сутки, ₽", validators=[MinValueValidator(1)])
    deposit = models.PositiveIntegerField("залог, ₽", default=0)
    image = models.CharField(
        "путь к локальному фото",
        max_length=255,
        blank=True,
        help_text="Путь внутри каталога static, например img/solaris.webp.",
        validators=[validate_local_image_path],
    )
    image_url = models.URLField(
        "HTTPS-ссылка на фото",
        blank=True,
        max_length=500,
        validators=[URLValidator(schemes=["https"])],
        help_text="Если заполнена, используется вместо локального фото.",
    )
    description = models.TextField("описание", blank=True)
    is_active = models.BooleanField("показывать в каталоге", default=True)

    class Meta:
        ordering = ["daily_price", "name", "pk"]
        verbose_name = "автомобиль"
        verbose_name_plural = "автомобили"
        constraints = [
            models.CheckConstraint(condition=Q(daily_price__gt=0), name="car_daily_price_positive"),
            models.CheckConstraint(condition=Q(seats__gt=0), name="car_seats_positive"),
        ]

    def __str__(self):
        return self.name

    def get_absolute_url(self):
        return reverse("rental:car_detail", kwargs={"slug": self.slug})

    @property
    def image_src(self):
        if self.image_url:
            return self.image_url
        if self.image:
            try:
                return static(self.image)
            except ValueError:
                # A deployed checkout can lose an image referenced by older data.
                return ""
        return ""


class BookingStatus(models.TextChoices):
    PENDING = "pending", "Ожидает подтверждения"
    CONFIRMED = "confirmed", "Подтверждена"
    CANCELLED = "cancelled", "Отменена"
    COMPLETED = "completed", "Завершена"


BLOCKING_STATUSES = (BookingStatus.PENDING, BookingStatus.CONFIRMED)


class BookingQuerySet(models.QuerySet):
    def overlapping(self, start_date, end_date):
        return self.filter(
            status__in=BLOCKING_STATUSES,
            start_date__lt=end_date,
            end_date__gt=start_date,
        )


class Booking(models.Model):
    Status = BookingStatus

    user = models.ForeignKey(User, verbose_name="клиент", on_delete=models.PROTECT, related_name="bookings")
    car = models.ForeignKey(Car, verbose_name="автомобиль", on_delete=models.PROTECT, related_name="bookings")
    start_date = models.DateField("дата получения")
    end_date = models.DateField("дата возврата")
    status = models.CharField("статус", max_length=16, choices=Status.choices, default=Status.PENDING)
    daily_price = models.PositiveIntegerField("цена за сутки, ₽")
    total_price = models.PositiveBigIntegerField("сумма аренды, ₽")
    deposit = models.PositiveIntegerField("залог, ₽")
    created_at = models.DateTimeField("создана", auto_now_add=True)
    updated_at = models.DateTimeField("изменена", auto_now=True)

    objects = BookingQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at", "-pk"]
        verbose_name = "бронь"
        verbose_name_plural = "бронирования"
        constraints = [
            models.CheckConstraint(condition=Q(end_date__gt=F("start_date")), name="booking_end_after_start"),
            models.CheckConstraint(
                condition=Q(daily_price__gt=0, total_price__gt=0),
                name="booking_prices_positive",
            ),
            models.CheckConstraint(condition=Q(status__in=BookingStatus.values), name="booking_status_valid"),
        ]
        indexes = [
            models.Index(fields=["car", "status", "start_date", "end_date"], name="booking_availability_idx"),
        ]

    def __str__(self):
        return f"№{self.pk} · {self.car}"

    @property
    def days(self):
        return (self.end_date - self.start_date).days

    @property
    def can_cancel(self):
        return self.status in BLOCKING_STATUSES and self.start_date > timezone.localdate()
