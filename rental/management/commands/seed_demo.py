from django.core.management.base import BaseCommand
from django.db import transaction

from rental.models import Car


class Command(BaseCommand):
    help = "Добавляет три демонстрационных автомобиля, сохраняя имеющиеся записи."

    @transaction.atomic
    def handle(self, *args, **options):
        cars = {
            "hyundai-solaris": {
                "name": "Hyundai Solaris",
                "category": Car.Category.ECONOMY,
                "daily_price": 2500,
                "deposit": 5000,
                "image": "img/solaris.webp",
                "description": "Компактный седан для города. Подходит для поездок по делам и коротких выездов за город.",
            },
            "geely-coolray": {
                "name": "Geely Coolray",
                "category": Car.Category.CROSSOVER,
                "daily_price": 3900,
                "deposit": 8000,
                "image": "img/coolray.webp",
                "description": "Городской кроссовер с высокой посадкой и просторным багажником для поездок с багажом.",
            },
            "toyota-camry": {
                "name": "Toyota Camry",
                "category": Car.Category.COMFORT,
                "daily_price": 4600,
                "deposit": 10000,
                "image": "img/camry.webp",
                "description": "Просторный седан для деловых поездок и путешествий по трассе.",
            },
        }
        created = 0
        for slug, data in cars.items():
            _, is_new = Car.objects.get_or_create(
                slug=slug,
                defaults={"transmission": Car.Transmission.AUTOMATIC, "fuel": Car.Fuel.PETROL, **data},
            )
            created += is_new
        self.stdout.write(self.style.SUCCESS(f"Добавлено демонстрационных автомобилей: {created}."))
