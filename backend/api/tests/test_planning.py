"""Contraintes, auto-planning et enregistrement des gardes."""
from datetime import date, timedelta
from io import StringIO

from django.core.management import call_command
from django.db import connection

from ..constraints import check_all_hard_constraints, check_no_overlap, check_rest_period
from ..engine_ga import HospiGA, save_planning
from ..models import (
    Certification,
    Preference,
    Shift,
    ShiftAssignment,
    ShiftRequiredCertification,
    ShiftType,
    Staff,
    StaffRole,
)
from ..soft_constraints import evaluate_fitness
from .base import MONDAY, PlanningTestCase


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

    def test_shift_starting_exactly_at_the_end_is_not_an_overlap(self):
        on_call = ShiftType.objects.create(name='Astreinte', duration_hours=0, on_call=True, rest_hours_required=0)
        a = self.staff('a')
        ShiftAssignment.objects.create(staff=a, shift=self.shift(0, 7, on_call))
        self.assertTrue(check_no_overlap(a, self.shift(0, 15))[0])
        self.assertFalse(check_no_overlap(a, self.shift(0, 14))[0])


class PeriodTests(PlanningTestCase):
    def generate_status(self, start, end):
        return self.client.post('/api/plannings/generate/', {'start_date': start, 'end_date': end},
                                content_type='application/json').status_code

    def test_planning_period_is_validated(self):
        self.assertEqual(self.generate_status('2027-06-07', '2027-06-13'), 200)
        for start, end in (
                ('', ''), ('2027-06-07', 'demain'), ('2027-06-13', '2027-06-07'), ('2027-01-01', '2037-01-01')):
            self.assertEqual(self.generate_status(start, end), 400, (start, end))

    def test_lists_can_be_limited_to_a_period(self):
        a = self.staff('a')
        first, second = (ShiftAssignment.objects.create(staff=a, shift=self.shift(day, 7)) for day in (0, 3))
        for url, ids in (('shifts', [second.shift_id]), ('assignments', [second.id])):
            rows = self.client.get(f'/api/{url}/', {'from_date': '2027-06-08'}).json()['results']
            self.assertEqual([r['id'] for r in rows], ids)
            self.assertEqual(self.client.get(f'/api/{url}/', {'from_date': '2027-02-31'}).status_code, 400)
        self.assertNotEqual(first.id, second.id)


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


class SoftPreferenceTests(PlanningTestCase):
    def penalty(self, preference, shift):
        a = self.staff('a')
        Preference.objects.create(staff=a, type=preference, start_date=date(2027, 1, 1))
        return evaluate_fitness([{'staff_id': a.id, 'shift': shift}], MONDAY, MONDAY)

    def test_morning_preference(self):
        self.assertEqual(self.penalty('PREFERENCE_MATIN', self.shift(0, 7)), 0)

    def test_morning_preference_not_met(self):
        self.assertGreater(self.penalty('PREFERENCE_MATIN', self.shift(0, 15)), 0)

    def test_night_preference(self):
        self.assertEqual(self.penalty('PREFERENCE_NUIT', self.shift(0, 22, self.night)), 0)

    def test_night_preference_not_met(self):
        self.assertGreater(self.penalty('PREFERENCE_NUIT', self.shift(0, 7)), 0)


class SeedDataTests(PlanningTestCase):
    def test_seed_is_repeatable_and_can_be_planned(self):
        call_command('seed_data', verbosity=0, stdout=StringIO())
        counts = Staff.objects.count(), Shift.objects.count(), StaffRole.objects.count()
        call_command('seed_data', verbosity=0, stdout=StringIO())
        self.assertEqual(counts, (10, 14, 10))
        self.assertEqual(counts, (Staff.objects.count(), Shift.objects.count(), StaffRole.objects.count()))
        first = Shift.objects.first().start_datetime.date()
        results, _ = HospiGA(first, first + timedelta(days=6), 10, 5).run()
        self.assertEqual(len(results), 28)
        self.assertEqual(save_planning(results), (28, []))


class ShiftTests(PlanningTestCase):
    def test_hours_are_kept_when_a_shift_is_created_then_edited(self):
        # Juin 2026 : le Maroc est à GMT+1
        body = {'care_unit': self.unit.id, 'shift_type': self.day.id, 'min_staff': 1,
                'start_datetime': '2026-06-08T07:00', 'end_datetime': '2026-06-08T15:00'}
        shift = self.client.post('/api/shifts/', body, content_type='application/json').json()
        url = f"/api/shifts/{shift['id']}/"

        def stored():
            with connection.cursor() as cursor:
                cursor.execute('SELECT start_datetime::text, end_datetime::text FROM shift WHERE id=%s', [shift['id']])
                return cursor.fetchone()

        self.assertEqual(stored(), ('2026-06-08 07:00:00', '2026-06-08 15:00:00'))
        self.assertEqual(shift['start_datetime'][:16], '2026-06-08T07:00')
        self.client.patch(url, {'min_staff': 2}, content_type='application/json')
        for wrong in ({'end_datetime': '2026-06-08T06:00'}, {'max_staff': 1}):
            self.assertEqual(self.client.patch(url, wrong, content_type='application/json').status_code, 400)
        self.assertEqual(stored(), ('2026-06-08 07:00:00', '2026-06-08 15:00:00'))

    def test_moving_a_staffed_shift_rechecks_the_rules(self):
        a, b = self.staff('a'), self.staff('b')
        shift = self.shift(1, 7, min_staff=2)
        kept = [ShiftAssignment.objects.create(staff=s, shift=shift).pk for s in (a, b)]
        ShiftAssignment.objects.create(staff=a, shift=self.shift(2, 7))

        def move(**body):
            return self.client.patch(f'/api/shifts/{shift.id}/', body, content_type='application/json')

        late = move(start_datetime='2027-06-08T20:00', end_datetime='2027-06-09T04:00')   # 3 h avant la suivante
        self.assertEqual(late.status_code, 409)
        self.assertIn('Repos', ' '.join(late.json()['violations']))
        self.assertEqual(move(min_staff=1, max_staff=1).status_code, 409)
        shift.refresh_from_db()
        self.assertEqual((shift.start_datetime.hour, shift.min_staff), (7, 2))
        self.assertEqual(move(start_datetime='2027-06-08T08:00').status_code, 200)
        self.assertEqual(sorted(shift.assignments.values_list('pk', flat=True)), kept)

    def test_shift_list_does_not_query_per_shift(self):
        cert = Certification.objects.create(name='RCP')
        for day in range(6):
            shift = self.shift(day, 7)
            ShiftRequiredCertification.objects.create(shift=shift, certification=cert)
        with self.assertNumQueries(6):   # nombre fixe, quel que soit le nombre de gardes
            rows = self.client.get('/api/shifts/').json()['results']
        self.assertEqual({r['required_certifications'][0]['certification_name'] for r in rows}, {'RCP'})
