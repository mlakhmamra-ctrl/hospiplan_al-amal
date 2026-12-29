"""Tableaux de bord."""
from datetime import date, datetime, time, timedelta
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.test import Client

from ..models import (
    Absence,
    AbsenceType,
    Account,
    CareUnit,
    Certification,
    Role,
    Service,
    Shift,
    ShiftAssignment,
    StaffCertification,
    StaffRole,
    StaffServiceAssignment,
)
from .base import MONDAY, PlanningTestCase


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
            with patch('api.dashboard_views._now', return_value=datetime.combine(today, time(hour))):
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
