from django import forms
from django.contrib.auth.forms import AuthenticationForm, BaseUserCreationForm
from django.utils import timezone

from .models import Car, User


class LoginForm(AuthenticationForm):
    username = forms.EmailField(
        label="Электронная почта",
        widget=forms.EmailInput(attrs={"autocomplete": "username", "autofocus": True}),
    )


class RegistrationForm(BaseUserCreationForm):
    class Meta:
        model = User
        fields = ("name", "email", "phone")
        widgets = {
            "name": forms.TextInput(attrs={"autocomplete": "name"}),
            "email": forms.EmailInput(attrs={"autocomplete": "email"}),
            "phone": forms.TextInput(attrs={"type": "tel", "autocomplete": "tel", "inputmode": "tel"}),
        }

    def clean_email(self):
        return User.objects.normalize_email(self.cleaned_data["email"])


class DateRangeForm(forms.Form):
    start_date = forms.DateField(
        label="Дата получения",
        input_formats=["%Y-%m-%d"],
        widget=forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
    )
    end_date = forms.DateField(
        label="Дата возврата",
        input_formats=["%Y-%m-%d"],
        widget=forms.DateInput(format="%Y-%m-%d", attrs={"type": "date"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.today = timezone.localdate()
        for field_name in ("start_date", "end_date"):
            self.fields[field_name].widget.attrs["min"] = self.today.isoformat()

    def clean(self):
        cleaned = super().clean()
        start_date = cleaned.get("start_date")
        end_date = cleaned.get("end_date")
        if start_date and start_date < self.today:
            self.add_error("start_date", "Дата получения уже прошла.")
        if start_date and end_date and end_date <= start_date:
            self.add_error("end_date", "Выберите дату возврата позже даты получения.")
        if start_date and not end_date and not self.has_error("end_date"):
            self.add_error("end_date", "Укажите дату возврата.")
        if end_date and not start_date and not self.has_error("start_date"):
            self.add_error("start_date", "Укажите дату получения.")
        return cleaned


class CatalogueFilterForm(DateRangeForm):
    category = forms.ChoiceField(
        label="Класс автомобиля",
        required=False,
        choices=[("", "Все автомобили"), *Car.Category.choices],
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["start_date"].required = False
        self.fields["end_date"].required = False
