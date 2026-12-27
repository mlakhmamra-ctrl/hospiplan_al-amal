"""
Tests de l'auto-planning et du repos minimum (PostgreSQL requis).

Les modèles sont en managed=False : la base de test ne contient donc pas leurs
tables, qui sont créées ici à partir des modèles.
"""
import random
from datetime import date, datetime, timedelta, timezone

from django.apps import apps
from django.db import connection
from django.test import TestCase

from .constraints import check_all_hard_constraints, check_rest_period
from .engine_ga import HospiGA, save_planning
from .models import (
    CareUnit, Contract, ContractType, Preference, Service, Shift, ShiftAssignment, ShiftType, Staff,
)

MONDAY = date(2027, 6, 7)


class PlanningTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        with connection.schema_editor() as editor:
            for model in apps.get_app_config('api').get_models():
                editor.create_model(model)

        cls.contract_type = ContractType.objects.create(name='CDI', max_hours_per_week=40)
        service = Service.objects.create(name='Urgences', bed_capacity=10)
        cls.unit = CareUnit.objects.create(service=service, name='Adultes')
        cls.day = ShiftType.objects.create(name='Jour', duration_hours=8)
        cls.night = ShiftType.objects.create(
            name='Nuit', duration_hours=8, night_shift=True, rest_hours_required=12)

    def setUp(self):
        random.seed(0)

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


class SavePlanningTests(PlanningTestCase):
    def test_duplicate_does_not_cancel_other_assignments(self):
        a, b = self.staff('a'), self.staff('b')
        s1, s2 = self.shift(0, 7, min_staff=2), self.shift(2, 7)
        created, rejected = save_planning(
            [self.item(a, s1), self.item(a, s1), self.item(b, s2)])
        self.assertEqual((created, len(rejected)), (2, 1))
        self.assertEqual(ShiftAssignment.objects.count(), 2)
        self.assertTrue(rejected[0]['reasons'])

    def test_malformed_and_unknown_items_are_reported(self):
        a, s = self.staff('a'), self.shift(0, 7)
        created, rejected = save_planning(
            [{}, 'x', {'staff_id': 'abc', 'shift_id': s.id}, {'staff_id': 0, 'shift_id': s.id}, self.item(a, s)])
        self.assertEqual((created, len(rejected)), (1, 4))

    def test_api_returns_409_when_nothing_is_saved(self):
        response = self.client.post(
            '/api/plannings/save/', {'assignments': [{'staff_id': 0, 'shift_id': 0}]},
            content_type='application/json')
        self.assertEqual(response.status_code, 409)
        self.assertTrue(response.json()['violations'])


class RestPeriodTests(PlanningTestCase):
    def test_rest_is_checked_before_and_after(self):
        a = self.staff('a')
        ShiftAssignment.objects.create(staff=a, shift=self.shift(1, 16))
        self.assertFalse(check_rest_period(a, self.shift(1, 7))[0])   # finit 1h avant
        self.assertFalse(check_rest_period(a, self.shift(2, 7))[0])   # commence 7h après
        self.assertTrue(check_rest_period(a, self.shift(2, 16))[0])


class GeneticEngineTests(PlanningTestCase):
    def assert_all_saved(self, results):
        created, rejected = save_planning(results)
        self.assertEqual(rejected, [])
        self.assertEqual(created, len(results))

    def test_every_proposal_is_accepted_when_saving(self):
        for i in range(8):
            self.staff(f's{i}')
        for day in range(7):
            self.shift(day, 7, min_staff=2)
            self.shift(day, 22, self.night, min_staff=2)
        results = self.generate()
        self.assertGreater(len(results), 0)
        self.assert_all_saved(results)

    def test_same_person_is_not_proposed_twice_for_one_shift(self):
        self.staff('seul')
        self.shift(0, 7, min_staff=3)
        self.assertEqual(len(self.generate()), 1)

    def test_weekly_quota_counts_existing_assignments(self):
        a = self.staff('a')
        for day in range(4):
            ShiftAssignment.objects.create(staff=a, shift=self.shift(day, 7))
        self.shift(4, 7)
        self.shift(5, 7)
        self.assertEqual(len(self.generate()), 1)   # 32h + 8h = 40h, puis quota atteint

    def test_existing_assignment_outside_period_blocks_short_rest(self):
        a = self.staff('a')
        ShiftAssignment.objects.create(staff=a, shift=self.shift(-1, 22, self.night))  # finit lundi 6h
        self.shift(0, 7)
        self.assertEqual(self.generate(), [])

    def test_hard_preference_is_respected(self):
        a = self.staff('a')
        Preference.objects.create(
            staff=a, type='REFUS_NUIT', is_hard_constraint=True, start_date=date(2027, 1, 1))
        self.shift(0, 22, self.night)
        self.assertEqual(self.generate(), [])

    def test_valid_assignment_still_passes_all_constraints(self):
        check_all_hard_constraints(self.staff('a'), self.shift(0, 7))
