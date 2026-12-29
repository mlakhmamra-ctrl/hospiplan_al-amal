"""
Base commune des tests (PostgreSQL requis).

Les modèles sont en managed=False : la base de test ne contient donc pas leurs
tables, qui sont créées ici avec le vrai schéma de « SQL HOSPIPLAN.sql ».
"""
import random
from datetime import date, datetime, timedelta, timezone

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import connection
from django.test import TestCase, override_settings

from ..engine_ga import HospiGA
from ..models import (
    CareUnit,
    Contract,
    ContractType,
    Service,
    Shift,
    ShiftType,
    Staff,
)

MONDAY = date(2027, 6, 7)


# Cache en mémoire : les tests ne touchent pas aux compteurs de connexion d'un serveur en marche
@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
class PlanningTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        sql = (settings.BASE_DIR.parent / 'SQL HOSPIPLAN.sql').read_text(encoding='utf-8')
        schema = sql[sql.index('CREATE TABLE staff ('):sql.index('-- SECTION 2')]
        with connection.cursor() as cursor:
            cursor.execute(schema)

        cls.contract_type = ContractType.objects.create(name='CDI', max_hours_per_week=40)
        service = Service.objects.create(name='Urgences', bed_capacity=10)
        cls.unit = CareUnit.objects.create(service=service, name='Adultes')
        cls.day = ShiftType.objects.create(name='Jour', duration_hours=8)
        cls.night = ShiftType.objects.create(
            name='Nuit', duration_hours=8, night_shift=True, rest_hours_required=12)
        cls.admin = get_user_model().objects.create_superuser('admin', password='Motdepasse-long-1')

    def setUp(self):
        random.seed(0)
        cache.clear()
        self.client.force_login(self.admin)

    def staff(self, name):
        staff = Staff.objects.create(
            first_name=name, last_name='Test', email=f'{name}@test.ma', hire_date=date(2020, 1, 1))
        Contract.objects.create(
            staff=staff, contract_type=self.contract_type, start_date=date(2020, 1, 1))
        return staff

    def shift(self, day, hour, shift_type=None, min_staff=1, hours=8):
        start = datetime(MONDAY.year, MONDAY.month, MONDAY.day, hour, tzinfo=timezone.utc) + timedelta(days=day)
        shift = Shift.objects.create(
            care_unit=self.unit, shift_type=shift_type or self.day, min_staff=min_staff,
            start_datetime=start, end_datetime=start + timedelta(hours=hours))
        return Shift.objects.get(pk=shift.pk)

    def generate(self, days=7):
        engine = HospiGA(MONDAY, MONDAY + timedelta(days=days - 1), population_size=10, generations=5)
        return engine.run()[0]

    @staticmethod
    def item(staff, shift):
        return {'staff_id': staff.id, 'shift_id': shift.id}
