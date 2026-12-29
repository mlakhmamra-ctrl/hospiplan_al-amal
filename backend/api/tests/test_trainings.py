"""Formations, inscriptions et attestations."""
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import Client

from ..models import (
    Absence,
    Account,
    Certification,
    ShiftAssignment,
    Staff,
    StaffCertification,
    Training,
    TrainingSession,
)
from ..training_views import add_months
from .base import MONDAY, PlanningTestCase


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
