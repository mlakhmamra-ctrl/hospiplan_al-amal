"""Connexion, comptes et droits par profil."""
from datetime import date

from django.contrib.auth import get_user_model
from django.test import Client

from ..models import (
    Absence,
    AbsenceType,
    Account,
    Certification,
    StaffCertification,
)
from ..urls import urlpatterns
from .base import MONDAY, PlanningTestCase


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

    def test_login_accepts_a_capital_letter_and_a_copied_space(self):
        self.account('cadre')
        for username, password, code in (
                ('Cadre ', self.PASSWORD + ' ', 200),
                ('cadre', self.PASSWORD.upper(), 400),
                ('cadr', self.PASSWORD, 400)):
            body = {'username': username, 'password': password}
            self.assertEqual(self.call(Client(), 'post', '/api/auth/login/', body), code, body)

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
