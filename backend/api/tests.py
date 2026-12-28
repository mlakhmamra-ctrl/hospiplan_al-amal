"""
Tests de l'auto-planning et du repos minimum (PostgreSQL requis).

Les modèles sont en managed=False : la base de test ne contient donc pas leurs
tables, qui sont créées ici avec le vrai schéma de « SQL HOSPIPLAN.sql ».
"""
import random
from datetime import date, datetime, time, timedelta, timezone
from io import StringIO
from unittest.mock import patch

from django.conf import settings
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.core.management import call_command
from django.db import connection
from django.test import Client, TestCase

from .constraints import check_all_hard_constraints, check_rest_period
from .engine_ga import HospiGA, save_planning
from .models import (
    Absence, AbsenceType, Account, CareUnit, Certification, Contract, ContractType, Preference, Role, Service, Shift, ShiftAssignment,
    ShiftRequiredCertification, ShiftType,
    Staff, StaffCertification, StaffRole, StaffServiceAssignment, Training, TrainingSession,
)
from .soft_constraints import evaluate_fitness
from .training_views import add_months
from .urls import urlpatterns

MONDAY = date(2027, 6, 7)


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


class StaffRoleTests(PlanningTestCase):
    def post(self, staff, role):
        return self.client.post(
            '/api/staff-roles/', {'staff': staff.id, 'role': role.id}, content_type='application/json')

    def test_several_roles_can_be_added_but_not_twice(self):
        a = self.staff('a')
        ide, cadre = Role.objects.create(name='IDE'), Role.objects.create(name='Cadre')
        self.assertEqual(self.post(a, ide).status_code, 201)
        self.assertEqual(self.post(a, cadre).status_code, 201)
        self.assertEqual(self.post(a, ide).status_code, 400)
        self.assertEqual(set(StaffRole.objects.values_list('role__name', flat=True)), {'IDE', 'Cadre'})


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


class AccessTests(PlanningTestCase):
    PASSWORD = 'Motdepasse-long-1'
    PUBLIC = {'health', 'auth-me', 'auth-login', 'auth-logout'}

    def account(self, role, staff=None):
        user = get_user_model().objects.create_user(role, password=self.PASSWORD)
        Account.objects.create(user=user, role=role, staff=staff)
        return user

    def as_role(self, role, staff=None):
        client = Client()
        client.force_login(self.account(role, staff))
        return client

    def call(self, client, method, url, data=None):
        return getattr(client, method)(url, data or {}, content_type='application/json').status_code

    def test_every_endpoint_is_closed_to_anonymous(self):
        checked = 0
        for pattern in urlpatterns:
            if pattern.name in self.PUBLIC:
                continue
            url = '/api/' + str(pattern.pattern).replace('<int:pk>', '1')
            for method in ('get', 'post', 'put', 'patch', 'delete'):
                self.assertEqual(self.call(Client(), method, url), 401, f'{method} {url}')
            checked += 1
        self.assertGreater(checked, 20)

    def test_soignant_cannot_write_nor_read_staff_files(self):
        client = self.as_role('soignant', self.staff('a'))
        for url in ('staff/', 'staff/1/', 'accounts/'):
            self.assertEqual(client.get(f'/api/{url}').status_code, 403, url)
        for url in ('shifts/', 'assignments/', 'absences/', 'plannings/generate/', 'plannings/save/',
                    'staff-certifications/', 'certifications/', 'staff/', 'accounts/'):
            self.assertEqual(self.call(client, 'post', f'/api/{url}'), 403, url)
        for url in ('shifts/', 'assignments/', 'dashboard/'):
            self.assertEqual(client.get(f'/api/{url}').status_code, 200, url)

    def test_soignant_only_sees_own_records(self):
        a, b = self.staff('a'), self.staff('b')
        kind = AbsenceType.objects.create(name='Formation')
        cert = Certification.objects.create(name='RCP')
        for person in (a, b):
            Absence.objects.create(
                staff=person, absence_type=kind, start_date=MONDAY, expected_end_date=MONDAY)
            StaffCertification.objects.create(
                staff=person, certification=cert, obtained_date=date(2026, 1, 1))
        client = self.as_role('soignant', a)
        for url in ('absences', 'staff-certifications'):
            rows = client.get(f'/api/{url}/').json()['results']
            self.assertEqual([r['staff'] for r in rows], [a.id], url)
        other = Absence.objects.get(staff=b)
        self.assertEqual(client.get(f'/api/absences/{other.id}/').status_code, 404)

    def test_cadre_manages_planning_but_not_staff_or_accounts(self):
        a, client = self.staff('a'), self.as_role('cadre')
        self.assertEqual(client.get('/api/staff/').status_code, 200)
        self.assertEqual(self.call(client, 'post', '/api/assignments/', self.item_api(a)), 201)
        self.assertEqual(self.call(client, 'delete', f'/api/staff/{a.id}/'), 403)
        self.assertEqual(self.call(client, 'post', '/api/staff/'), 403)
        self.assertEqual(client.get('/api/accounts/').status_code, 403)

    def item_api(self, staff):
        return {'staff': staff.id, 'shift': self.shift(0, 7).id}

    def test_user_without_role_has_no_access(self):
        client = Client()
        client.force_login(get_user_model().objects.create_user('x', password=self.PASSWORD))
        self.assertEqual(client.get('/api/shifts/').status_code, 403)
        self.assertIsNone(client.get('/api/auth/me/').json()['user'])

    def test_login_requires_csrf_and_opens_a_session(self):
        self.account('cadre')
        client = Client(enforce_csrf_checks=True)
        body = {'username': 'cadre', 'password': self.PASSWORD}
        self.assertEqual(self.call(client, 'post', '/api/auth/login/', body), 403)
        client.get('/api/auth/me/')
        headers = {'X-CSRFToken': client.cookies['csrftoken'].value}
        response = client.post('/api/auth/login/', body, content_type='application/json', headers=headers)
        self.assertEqual(response.json()['user']['role'], 'cadre')
        self.assertEqual(client.get('/api/staff/').status_code, 200)
        self.assertEqual(self.call(client, 'post', '/api/plannings/save/'), 403)   # sans jeton CSRF

    def test_login_attempts_are_limited(self):
        body = {'username': 'admin', 'password': 'faux'}
        codes = [self.call(Client(), 'post', '/api/auth/login/', body) for _ in range(11)]
        self.assertEqual(codes, [400] * 10 + [429])

    def test_admin_manages_accounts(self):
        a = self.staff('a')
        body = {'username': 'aya', 'password': self.PASSWORD, 'role': 'soignant'}
        self.assertEqual(self.call(self.client, 'post', '/api/accounts/', body), 400)   # fiche manquante
        body['staff'] = a.id
        self.assertEqual(self.call(self.client, 'post', '/api/accounts/', {**body, 'password': '123'}), 400)
        self.assertEqual(self.call(self.client, 'post', '/api/accounts/', body), 201)
        user = get_user_model().objects.get(username='aya')
        self.assertTrue(user.check_password(self.PASSWORD))
        client = Client()
        client.force_login(user)
        self.assertEqual(client.get('/api/shifts/').status_code, 200)
        self.assertEqual(self.call(self.client, 'patch', f'/api/accounts/{user.id}/', {'is_active': False}), 200)
        self.assertEqual(client.get('/api/shifts/').status_code, 401)
        self.assertEqual(
            self.call(self.client, 'patch', f'/api/accounts/{self.admin.id}/', {'is_active': False}), 400)


class CertificationTests(PlanningTestCase):
    def send(self, method, url, data):
        return getattr(self.client, method)(f'/api/{url}', data, content_type='application/json')

    def test_attribute_renew_and_remove(self):
        a, cert = self.staff('a'), Certification.objects.create(name='RCP')
        body = {'staff': a.id, 'certification': cert.id, 'obtained_date': '2026-01-01', 'expiration_date': None}
        created = self.send('post', 'staff-certifications/', body)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(self.send('post', 'staff-certifications/', body).status_code, 400)
        url = f"staff-certifications/{created.json()['id']}/"
        self.assertEqual(self.send('patch', url, {'expiration_date': '2025-01-01'}).status_code, 400)
        renewed = {'obtained_date': '2027-01-01', 'expiration_date': '2029-01-01'}
        self.assertEqual(self.send('patch', url, renewed).status_code, 200)
        self.assertEqual(self.send('delete', url, {}).status_code, 204)

    def test_required_certifications_are_enforced(self):
        holder, other = self.staff('a'), self.staff('b')
        certs = [Certification.objects.create(name=n) for n in ('RCP', 'SMUR')]
        for cert in certs:
            StaffCertification.objects.create(
                staff=holder, certification=cert, obtained_date=date(2026, 1, 1))
        response = self.send('post', 'shifts/', {
            'care_unit': self.unit.id, 'shift_type': self.day.id, 'min_staff': 1, 'max_staff': None,
            'start_datetime': '2027-06-07T07:00', 'end_datetime': '2027-06-07T15:00',
            'required_certification_ids': [c.id for c in certs]})
        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(response.json()['required_certifications']), 2)
        shift = response.json()['id']
        self.assertEqual(self.send('post', 'assignments/', {'staff': other.id, 'shift': shift}).status_code, 409)
        self.assertEqual([r['staff_id'] for r in self.generate()], [holder.id])

class AbsenceTests(PlanningTestCase):
    def declare(self, staff, start, end):
        kind, _ = AbsenceType.objects.get_or_create(name='Maladie')
        return self.client.post('/api/absences/', {
            'staff': staff.id, 'absence_type': kind.id, 'start_date': start, 'expected_end_date': end,
        }, content_type='application/json')

    def test_reversed_dates_are_refused(self):
        response = self.declare(self.staff('a'), '2027-06-08', '2027-06-07')
        self.assertEqual(response.status_code, 400)
        self.assertIn('expected_end_date', response.json())

    def test_conflicts_are_listed_and_can_be_released(self):
        a = self.staff('a')
        inside, outside = (
            ShiftAssignment.objects.create(staff=a, shift=self.shift(day, 7)) for day in (0, 3))
        self.assertEqual(self.client.delete(f'/api/assignments/{inside.id}/').status_code, 409)
        response = self.declare(a, '2027-06-07', '2027-06-08')
        self.assertEqual(response.status_code, 201)
        self.assertEqual([c['assignment'] for c in response.json()['conflicts']], [inside.id])
        self.assertEqual(self.client.delete(f'/api/assignments/{inside.id}/').status_code, 204)
        self.assertEqual(self.client.delete(f'/api/assignments/{outside.id}/').status_code, 409)


class PasswordTests(PlanningTestCase):
    def test_user_changes_own_password(self):
        user = get_user_model().objects.create_user('aya', password='Motdepasse-long-1')
        Account.objects.create(user=user, role='cadre')
        here, elsewhere = Client(), Client()
        here.force_login(user)
        elsewhere.force_login(user)

        def change(current, new):
            return here.post('/api/auth/password/', {'current_password': current, 'new_password': new},
                             content_type='application/json').status_code

        self.assertEqual(change('faux', 'Autre-passe-long-2'), 400)
        self.assertEqual(change('Motdepasse-long-1', '123'), 400)
        self.assertEqual(change('Motdepasse-long-1', 'Autre-passe-long-2'), 204)
        self.assertEqual(here.get('/api/shifts/').status_code, 200)
        self.assertEqual(elsewhere.get('/api/shifts/').status_code, 401)


class TrainingTests(PlanningTestCase):
    def setUp(self):
        super().setUp()
        self.a, self.b = self.staff('a'), self.staff('b')
        self.cert = Certification.objects.create(name='RCP')
        self.training = Training.objects.create(
            title='Recyclage RCP', certification=self.cert, validity_months=24)

    def session(self, start=MONDAY, days=2, capacity=5):
        return TrainingSession.objects.create(
            training=self.training, start_date=start, end_date=start + timedelta(days=days - 1),
            capacity=capacity)

    def past_session(self):
        return self.session(date.today() - timedelta(days=10))

    def send(self, url, data=None, client=None, method='post'):
        return getattr(client or self.client, method)(
            f'/api/{url}', data or {}, content_type='application/json')

    def enroll(self, session, staff):
        return self.send('enrollments/', {'session': session.id, 'staff': staff.id})

    def soignant(self, staff):
        user = get_user_model().objects.create_user(f'user-{staff.id}')
        Account.objects.create(user=user, role='soignant', staff=staff)
        client = Client()
        client.force_login(user)
        return client

    def test_enrollment_blocks_planning_and_lists_conflicts(self):
        assigned = ShiftAssignment.objects.create(staff=self.a, shift=self.shift(0, 7))
        Staff.objects.exclude(pk=self.a.pk).update(is_active=False)
        response = self.enroll(self.session(), self.a)
        self.assertEqual((response.status_code, response.json()['status']), (201, 'confirmed'))
        self.assertEqual([c['assignment'] for c in response.json()['conflicts']], [assigned.id])
        self.shift(1, 7)
        self.assertEqual(self.generate(), [])
        absence = Absence.objects.get(staff=self.a)
        self.assertEqual(self.client.delete(f'/api/absences/{absence.id}/').status_code, 400)
        self.assertEqual(self.client.delete(f"/api/enrollments/{response.json()['id']}/").status_code, 204)
        self.assertFalse(Absence.objects.exists())

    def test_capacity_duplicates_and_absences_are_checked(self):
        session = self.session(capacity=1)
        self.assertEqual(self.enroll(session, self.a).status_code, 201)
        self.assertEqual(self.enroll(session, self.a).status_code, 400)
        self.assertEqual(self.enroll(session, self.b).status_code, 400)          # complète
        self.assertEqual(self.enroll(self.session(), self.a).status_code, 400)   # déjà en formation
        self.assertEqual(Absence.objects.count(), 1)

    def test_soignant_requests_then_manager_decides(self):
        session = self.session()
        client = self.soignant(self.a)
        # Le soignant ne peut demander que pour lui-même
        response = self.send('enrollments/', {'session': session.id, 'staff': self.b.id}, client)
        self.assertEqual((response.json()['staff'], response.json()['status']), (self.a.id, 'requested'))
        self.assertFalse(Absence.objects.exists())
        url = f"enrollments/{response.json()['id']}/"
        self.assertEqual(self.send(url + 'confirm/', client=client).status_code, 403)
        self.assertEqual(self.send(url + 'confirm/').json()['status'], 'confirmed')
        self.assertEqual(client.delete(f'/api/{url}').status_code, 400)
        other = self.enroll(session, self.b).json()['id']
        self.assertEqual(client.delete(f'/api/enrollments/{other}/').status_code, 404)
        self.assertEqual(len(client.get('/api/enrollments/').json()['results']), 1)
        for name in ('trainings/', 'training-sessions/', f'training-sessions/{session.id}/cancel/',
                     f'training-sessions/{session.id}/complete/'):
            self.assertEqual(self.send(name, client=client).status_code, 403, name)

    def test_refused_request(self):
        client = self.soignant(self.a)
        pk = self.send('enrollments/', {'session': self.session().id}, client).json()['id']
        self.assertEqual(self.send(f'enrollments/{pk}/refuse/').json()['status'], 'refused')
        self.assertFalse(Absence.objects.exists())

    def test_completion_issues_attestation_and_renews_certification(self):
        old = StaffCertification.objects.create(
            staff=self.a, certification=self.cert,
            obtained_date=date(2020, 1, 1), expiration_date=date(2022, 1, 1))
        session = self.past_session()
        a, b = (self.enroll(session, s).json()['id'] for s in (self.a, self.b))
        url = f'training-sessions/{session.id}/complete/'
        self.assertEqual(self.send(url).status_code, 400)
        self.assertEqual(self.send(url, {'present': [999999]}).status_code, 400)
        self.assertEqual(self.send(url, {'present': [a]}).json()['status'], 'completed')
        self.assertEqual(self.send(url, {'present': [a]}).status_code, 400)      # déjà clôturée
        old.refresh_from_db()
        self.assertEqual(old.obtained_date, session.end_date)
        self.assertEqual(old.expiration_date, add_months(session.end_date, 24))
        self.assertFalse(StaffCertification.objects.filter(staff=self.b).exists())
        attestation = self.soignant(self.a).get(f'/api/enrollments/{a}/attestation/')
        self.assertEqual(attestation.json()['staff_name'], str(self.a))
        self.assertTrue(attestation.json()['number'].startswith('ATT-'))
        self.assertEqual(self.client.get(f'/api/enrollments/{b}/attestation/').status_code, 404)
        self.assertEqual(self.soignant(self.b).get(f'/api/enrollments/{a}/attestation/').status_code, 404)

    def test_permanent_certification_is_not_shortened(self):
        StaffCertification.objects.create(
            staff=self.a, certification=self.cert, obtained_date=date(2020, 1, 1))
        session = self.past_session()
        a = self.enroll(session, self.a).json()['id']
        self.send(f'training-sessions/{session.id}/complete/', {'present': [a]})
        self.assertIsNone(StaffCertification.objects.get(staff=self.a).expiration_date)

    def test_future_session_cannot_be_completed(self):
        session = self.session(date.today() + timedelta(days=5))
        self.assertEqual(
            self.send(f'training-sessions/{session.id}/complete/', {'present': []}).status_code, 400)

    def test_moving_and_cancelling_a_session_updates_absences(self):
        session = self.session()
        self.enroll(session, self.a)
        url = f'training-sessions/{session.id}/'
        self.assertEqual(self.send(url, {'end_date': '2027-06-01'}, method='patch').status_code, 400)
        moved = {'start_date': '2027-06-14', 'end_date': '2027-06-15'}
        self.assertEqual(self.send(url, moved, method='patch').status_code, 200)
        self.assertEqual(Absence.objects.get().start_date, date(2027, 6, 14))
        self.assertEqual(self.send(url + 'cancel/').json()['status'], 'cancelled')
        self.assertFalse(Absence.objects.exists())
        self.assertEqual(self.enroll(session, self.b).status_code, 400)

    def test_add_months_handles_short_months(self):
        self.assertEqual(add_months(date(2027, 1, 31), 1), date(2027, 2, 28))
        self.assertEqual(add_months(date(2027, 12, 15), 24), date(2029, 12, 15))


class DashboardTests(PlanningTestCase):
    def setUp(self):
        super().setUp()
        self.a = self.staff('a')
        self.offset = (date.today() - MONDAY).days
        self.shift(self.offset + 1, 22, self.night, min_staff=2)   # créée avant : l'ordre vient de la date
        self.covered = self.shift(self.offset, 0, min_staff=1, hours=24)
        self.empty = self.shift(self.offset, 15)
        self.shift(self.offset + 7, 7)   # hors des 7 jours
        self.overnight = self.shift(self.offset - 1, 23, self.night)
        self.yesterday = self.shift(self.offset - 1, 7)
        ShiftAssignment.objects.create(staff=self.a, shift=self.covered)

    def dashboard_of(self, role, staff):
        user = get_user_model().objects.create_user(f'compte-{role}')
        Account.objects.create(user=user, role=role, staff=staff)
        client = Client()
        client.force_login(user)
        return client.get('/api/dashboard/').json(), client

    def test_admin_sees_the_whole_hospital(self):
        data = self.client.get('/api/dashboard/').json()
        self.assertEqual(data['scope'], 'hospital')
        self.assertEqual([d['total'] for d in data['coverage']], [2, 1, 0, 0, 0, 0, 0])
        self.assertEqual((data['gardes_cette_semaine'], data['gardes_non_couvertes_7j']), (3, 2))
        self.assertEqual(data['uncovered'][0]['id'], self.empty.id)
        self.assertEqual([(u['missing'], u['is_night']) for u in data['uncovered']], [(1, False), (2, True)])

    def test_duty_day_runs_from_7_to_7(self):
        today = date.today()
        for hour, day, expected in (
            (12, today, [self.covered, self.empty]),
            # À 3 h, on est encore dans la journée de garde commencée la veille
            (3, today - timedelta(days=1), [self.yesterday, self.overnight, self.covered]),
        ):
            with patch('api.views._now', return_value=datetime.combine(today, time(hour))):
                data = self.client.get('/api/dashboard/').json()
            self.assertEqual(data['duty_day'], day.isoformat())
            self.assertEqual([s['id'] for s in data['today_shifts']], [s.id for s in expected])
            self.assertEqual(data['on_duty'], 1)

        self.assertEqual([(s['total'], s['uncovered']) for s in data['services']], [(3, 2)])

    def test_cadre_sees_only_the_managed_service(self):
        boss, nurse = self.staff('chef'), self.staff('infirmier')
        other = Service.objects.create(name='Cardiologie', bed_capacity=5, manager=boss)
        StaffServiceAssignment.objects.create(staff=nurse, service=other, start_date=date(2020, 1, 1))
        self.shift(self.offset, 7)
        mine = Shift.objects.order_by('-id').first()
        Shift.objects.filter(pk=mine.pk).update(
            care_unit=CareUnit.objects.create(service=other, name='USIC'))
        data, client = self.dashboard_of('cadre', boss)
        self.assertEqual(data['scope'], 'service')
        self.assertEqual([s['name'] for s in data['services']], ['Cardiologie'])
        self.assertEqual((data['total_staff_actif'], data['gardes_cette_semaine']), (1, 1))
        self.assertEqual([u['id'] for u in data['uncovered']], [mine.id])
        self.assertEqual(client.get('/api/auth/me/').json()['user']['services'], ['Cardiologie'])
        kind = AbsenceType.objects.create(name='Maladie')
        for person in (nurse, self.a):
            Absence.objects.create(staff=person, absence_type=kind, start_date=date(2027, 6, 1),
                                   expected_end_date=date(2027, 6, 2))
        for url, key in (('/api/staff/', 'id'), ('/api/absences/', 'staff')):
            rows = client.get(url, {'equipe': 1}).json()['results']
            self.assertEqual([r[key] for r in rows], [nurse.id])
            self.assertGreater(client.get(url).json()['count'], 1)

    def test_report_details_and_access(self):
        StaffServiceAssignment.objects.create(staff=self.a, service=self.unit.service, start_date=date(2020, 1, 1))
        StaffRole.objects.create(staff=self.a, role=Role.objects.create(name='IDE'))
        cert = Certification.objects.create(name='RCP')
        StaffCertification.objects.create(staff=self.a, certification=cert, obtained_date=date(2020, 1, 1),
                                          expiration_date=date.today() + timedelta(days=30))
        Absence.objects.create(staff=self.a, absence_type=AbsenceType.objects.create(name='Maladie'),
                               start_date=date.today(), expected_end_date=date.today() + timedelta(days=2))
        data = self.client.get('/api/report/').json()
        self.assertEqual([(s['id'], s['assigned'], s['hours']) for s in data['shifts']][:2],
                         [(self.covered.id, 1, 24), (self.empty.id, 0, 8)])
        self.assertEqual((len(data['shifts']), len(self.client.get('/api/report/?days=28').json()['shifts'])), (3, 4))
        self.assertEqual([(a['service'], a['type']) for a in data['absences']], [('Urgences', 'Maladie')])
        self.assertEqual(data['roles'], [{'service': 'Urgences', 'role': 'IDE', 'count': 1}])
        self.assertEqual(data['certifications'], [{'service': 'Urgences', 'state': 'soon', 'count': 1}])
        _, soignant = self.dashboard_of('soignant', self.a)
        self.assertEqual(soignant.get('/api/report/').status_code, 403)

    def test_candidates_are_only_people_who_can_take_the_shift(self):
        service = self.unit.service
        other = Service.objects.create(name='Cardiologie', bed_capacity=5)
        free, away, elsewhere = self.staff('Libre'), self.staff('Absente'), self.staff('Ailleurs')
        for person, where in ((free, service), (away, service), (elsewhere, other)):
            StaffServiceAssignment.objects.create(staff=person, service=where, start_date=date(2020, 1, 1))
        StaffRole.objects.create(staff=free, role=Role.objects.create(name='IDE'))
        day = self.empty.start_datetime.date()
        Absence.objects.create(staff=away, absence_type=AbsenceType.objects.create(name='Maladie'),
                               start_date=day, expected_end_date=day)
        url = f'/api/shifts/{self.empty.id}/candidates/'
        self.assertEqual(self.client.get(url).json(), [{'id': free.id, 'name': 'Libre Test', 'role': 'IDE'}])
        ShiftAssignment.objects.create(shift=self.empty, staff=free)
        self.assertEqual(self.client.get(url).json(), [])
        # Un soignant n'y a pas accès, un cadre seulement dans ses services
        self.assertEqual(self.dashboard_of('soignant', self.a)[1].get(url).status_code, 403)
        other.manager = elsewhere
        other.save()
        self.assertEqual(self.dashboard_of('cadre', elsewhere)[1].get(url).status_code, 404)

    def test_cadre_without_service_sees_the_hospital(self):
        self.assertEqual(self.dashboard_of('cadre', None)[0]['scope'], 'hospital')

    def test_soignant_receives_only_personal_data(self):
        colleague = self.staff('b')
        ShiftAssignment.objects.create(staff=colleague, shift=self.covered)
        data, client = self.dashboard_of('soignant', self.a)
        self.assertEqual(data['scope'], 'personal')
        self.assertEqual([s['id'] for s in data['my_shifts']], [self.covered.id])
        self.assertEqual((data['week_hours'], data['team']), (24, [str(colleague)]))
        for key in ('coverage', 'uncovered', 'total_staff_actif', 'absent_staff', 'services'):
            self.assertNotIn(key, data)
        rows = client.get('/api/shifts/', {'staff': self.a.id}).json()['results']
        self.assertEqual([(r['id'], r['assigned_count']) for r in rows], [(self.covered.id, 2)])


class ShiftListTests(PlanningTestCase):
    def test_shift_list_does_not_query_per_shift(self):
        cert = Certification.objects.create(name='RCP')
        for day in range(6):
            shift = self.shift(day, 7)
            ShiftRequiredCertification.objects.create(shift=shift, certification=cert)
        with self.assertNumQueries(6):   # nombre fixe, quel que soit le nombre de gardes
            rows = self.client.get('/api/shifts/').json()['results']
        self.assertEqual({r['required_certifications'][0]['certification_name'] for r in rows}, {'RCP'})
