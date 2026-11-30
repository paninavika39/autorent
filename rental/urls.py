from django.contrib.auth.views import LogoutView
from django.urls import path

from . import views

app_name = "rental"

urlpatterns = [
    path("", views.home, name="home"),
    path("catalog/", views.catalog, name="catalog"),
    path("cars/<slug:slug>/", views.car_detail, name="car_detail"),
    path("login/", views.RentalLoginView.as_view(), name="login"),
    path("register/", views.RegisterView.as_view(), name="register"),
    path("logout/", LogoutView.as_view(next_page="rental:home"), name="logout"),
    path("account/", views.account, name="account"),
    path("account/bookings/<int:pk>/cancel/", views.cancel_booking, name="cancel_booking"),
]
