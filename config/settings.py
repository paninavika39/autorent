import os
import re
from pathlib import Path
from urllib.parse import urlsplit

from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", interpolate=False)


def env_bool(name, default=False):
    value = os.getenv(name)
    if value is None:
        return default
    values = {"1": True, "0": False, "true": True, "false": False}
    try:
        return values[value.lower().strip()]
    except KeyError as exc:
        raise ImproperlyConfigured(f"{name}: укажите 1 или 0.") from exc


def env_list(name, default=""):
    return [item.strip() for item in os.getenv(name, default).split(",") if item.strip()]


def env_https_url(name):
    value = os.getenv(name, "").strip()
    if not value:
        return ""
    try:
        url = urlsplit(value)
        if url.scheme == "https" and url.hostname and not url.username:
            return value
    except ValueError:
        pass
    raise ImproperlyConfigured(f"{name}: укажите полный HTTPS-адрес.")


DEBUG = env_bool("DJANGO_DEBUG", True)
SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "django-insecure-local-development-key-only" if DEBUG else "")
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]" if DEBUG else "")
CSRF_TRUSTED_ORIGINS = env_list("DJANGO_CSRF_TRUSTED_ORIGINS")

if not DEBUG:
    if len(SECRET_KEY) < 50 or SECRET_KEY.startswith(("django-insecure-", "replace-")):
        raise ImproperlyConfigured("Установите случайный DJANGO_SECRET_KEY длиной от 50 символов.")
    if not ALLOWED_HOSTS:
        raise ImproperlyConfigured("Укажите домен в DJANGO_ALLOWED_HOSTS.")

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rental.apps.RentalConfig",
]
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]
ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [BASE_DIR / "templates"],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
                "config.context_processors.rental_site",
            ],
        },
    },
]

postgres_host = os.getenv("POSTGRES_HOST", "").strip()
if postgres_host:
    postgres_password = os.getenv("POSTGRES_PASSWORD", "")
    if not DEBUG and (not postgres_password or postgres_password.startswith("replace-")):
        raise ImproperlyConfigured("Установите отдельный пароль PostgreSQL в POSTGRES_PASSWORD.")
    pg_options = {"connect_timeout": 5}
    sslmode = os.getenv("POSTGRES_SSLMODE", "").strip()
    if sslmode:
        pg_options["sslmode"] = sslmode
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": os.getenv("POSTGRES_DB", "autorent"),
            "USER": os.getenv("POSTGRES_USER", "autorent"),
            "PASSWORD": postgres_password,
            "HOST": postgres_host,
            "PORT": os.getenv("POSTGRES_PORT", "5432"),
            "OPTIONS": pg_options,
        },
    }
else:
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": os.getenv("SQLITE_PATH") or BASE_DIR / "db.sqlite3",
            "OPTIONS": {"timeout": 20, "transaction_mode": "IMMEDIATE"},
        },
    }

AUTH_USER_MODEL = "rental.User"
LOGIN_URL = "rental:login"
LOGIN_REDIRECT_URL = "rental:account"
AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator", "OPTIONS": {"min_length": 10}},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ru"
TIME_ZONE = os.getenv("DJANGO_TIME_ZONE", "Europe/Moscow")
USE_I18N = True
USE_TZ = True
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

STATIC_URL = "/static/"
STATICFILES_DIRS = [BASE_DIR / "static"]
STATIC_ROOT = BASE_DIR / "staticfiles"
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {
        "BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"
        if DEBUG else "whitenoise.storage.CompressedManifestStaticFilesStorage",
    },
}

SESSION_COOKIE_SECURE = CSRF_COOKIE_SECURE = env_bool("DJANGO_SECURE_COOKIES", not DEBUG)
SECURE_SSL_REDIRECT = env_bool("DJANGO_SECURE_SSL_REDIRECT", not DEBUG)
SECURE_HSTS_SECONDS = int(os.getenv("DJANGO_HSTS_SECONDS", "31536000" if not DEBUG else "0"))
X_FRAME_OPTIONS = "DENY"
CSRF_FAILURE_VIEW = "config.views.csrf_failure"
if env_bool("DJANGO_TRUST_PROXY"):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

phone = os.getenv("RENTAL_PHONE", "+70000000000").strip()
if phone and not re.fullmatch(r"\+[1-9][0-9]{6,14}", phone):
    raise ImproperlyConfigured("RENTAL_PHONE: используйте международный формат, например +70000000000.")
RENTAL_SITE = {
    "name": os.getenv("RENTAL_NAME", "Поворот"),
    "phone": os.getenv("RENTAL_PHONE_DISPLAY") or ("+7 (000) 000-00-00" if phone == "+70000000000" else phone),
    "phone_href": f"tel:{phone}" if phone else "",
    "email": os.getenv("RENTAL_EMAIL", "rental@example.com"),
    "city": os.getenv("RENTAL_CITY", "Москва"),
    "address": os.getenv("RENTAL_ADDRESS", "Адрес выдачи уточнит менеджер"),
    "hours": os.getenv("RENTAL_HOURS", "Ежедневно с 09:00 до 21:00"),
    "maps_url": env_https_url("RENTAL_MAPS_URL"),
    "privacy_url": env_https_url("RENTAL_PRIVACY_URL"),
}
