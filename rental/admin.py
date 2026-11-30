from django import forms
from django.contrib import admin, messages
from django.contrib.auth.admin import UserAdmin
from django.contrib.auth.forms import AdminUserCreationForm, UserChangeForm
from django.contrib.staticfiles import finders

from .models import Booking, Car, User, validate_local_image_path
from .services import change_booking_status


class RentalUserCreationForm(AdminUserCreationForm):
    class Meta(AdminUserCreationForm.Meta):
        model = User
        fields = ("email", "name", "phone")

    def clean_email(self):
        return User.objects.normalize_email(self.cleaned_data["email"])


class RentalUserChangeForm(UserChangeForm):
    class Meta(UserChangeForm.Meta):
        model = User


@admin.register(User)
class RentalUserAdmin(UserAdmin):
    form = RentalUserChangeForm
    add_form = RentalUserCreationForm
    list_display = ("email", "name", "phone", "is_staff", "is_active")
    search_fields = ("email", "name", "phone")
    ordering = ("email",)
    fieldsets = (
        (None, {"fields": ("email", "password")}),
        ("Контактные данные", {"fields": ("name", "phone")}),
        ("Права доступа", {"fields": ("is_active", "is_staff", "is_superuser", "groups", "user_permissions")}),
        ("История", {"fields": ("last_login", "date_joined")}),
    )
    add_fieldsets = (
        (None, {
            "classes": ("wide",),
            "fields": ("email", "name", "phone", "usable_password", "password1", "password2"),
        }),
    )

    def has_view_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_view_permission(request, obj)

    def has_add_permission(self, request):
        return request.user.is_superuser and super().has_add_permission(request)

    def has_change_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_change_permission(request, obj)

    def has_delete_permission(self, request, obj=None):
        return request.user.is_superuser and super().has_delete_permission(request, obj)


class CarAdminForm(forms.ModelForm):
    class Meta:
        model = Car
        fields = "__all__"

    def clean_image(self):
        image = self.cleaned_data["image"]
        if image and image != self.instance.image:
            validate_local_image_path(image)
            if not finders.find(image):
                raise forms.ValidationError("Файл не найден в каталоге static.")
        return image


@admin.register(Car)
class CarAdmin(admin.ModelAdmin):
    form = CarAdminForm
    list_display = ("name", "category", "daily_price", "deposit", "is_active")
    list_filter = ("category", "is_active", "transmission", "fuel")
    prepopulated_fields = {"slug": ("name",)}
    search_fields = ("name", "slug")


@admin.register(Booking)
class BookingAdmin(admin.ModelAdmin):
    list_display = ("id", "car", "user", "start_date", "end_date", "status", "total_price")
    list_filter = ("status", "car")
    list_select_related = ("car", "user")
    search_fields = ("=id", "car__name", "user__name", "user__email", "user__phone")
    date_hierarchy = "start_date"
    actions = ("confirm_bookings", "cancel_bookings", "complete_bookings")
    readonly_fields = (
        "user", "customer_phone", "car", "start_date", "end_date", "status",
        "daily_price", "total_price", "deposit", "created_at", "updated_at",
    )

    def has_add_permission(self, request):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def has_change_permission(self, request, obj=None):
        return obj is None and super().has_change_permission(request)

    @admin.display(description="Телефон клиента")
    def customer_phone(self, booking):
        return booking.user.phone

    def _transition_bookings(self, request, queryset, target_status):
        selected = queryset.count()
        updated = change_booking_status(queryset, target_status)
        if updated:
            self.message_user(request, f"Обновлено бронирований: {updated}.", level=messages.SUCCESS)
        if selected > updated:
            self.message_user(
                request,
                f"Пропущено бронирований: {selected - updated}. Переход недоступен для их статуса или дат.",
                level=messages.WARNING,
            )

    @admin.action(description="Подтвердить выбранные брони", permissions=["change"])
    def confirm_bookings(self, request, queryset):
        self._transition_bookings(request, queryset, Booking.Status.CONFIRMED)

    @admin.action(description="Отменить выбранные брони", permissions=["change"])
    def cancel_bookings(self, request, queryset):
        self._transition_bookings(request, queryset, Booking.Status.CANCELLED)

    @admin.action(description="Завершить выбранные брони", permissions=["change"])
    def complete_bookings(self, request, queryset):
        self._transition_bookings(request, queryset, Booking.Status.COMPLETED)
