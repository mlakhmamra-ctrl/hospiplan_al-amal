"""Un cadre de santé ne modifie que les services qu'il dirige."""
from datetime import date, timedelta

from django.contrib.auth import get_user_model
from django.test import Client

from ..models import (
    Absence,
    AbsenceType,
    Account,
    CareUnit,
    Certification,
    Enrollment,
    Service,
    Shift,
    ShiftAssignment,
    StaffCertification,
    StaffServiceAssignment,
    Training,
    TrainingSession,
)
from .base import MONDAY, PlanningTestCase


class CadreScopeTests(PlanningTestCase):
    def setUp(self):
        super().setUp()
        self.boss, self.mine, self.other = self.staff('chef'), self.staff('dedans'), self.staff('dehors')
        self.service = Service.objects.create(name='Cardiologie', bed_capacity=5, manager=self.boss)
        self.my_unit = CareUnit.objects.create(service=self.service, name='USIC')
        for person, service in ((self.mine, self.service), (self.other, self.unit.service)):
            StaffServiceAssignment.objects.create(staff=person, service=service, start_date=date(2020, 1, 1))
        self.other_shift = self.shift(0, 7)
        self.my_shift = self.shift(1, 7)
        Shift.objects.filter(pk=self.my_shift.pk).update(care_unit=self.my_unit)
        user = get_user_model().objects.create_user('cadre')
        Account.objects.create(user=user, role='cadre', staff=self.boss)
        self.cadre = Client()
        self.cadre.force_login(user)

    def send(self, method, url, data=None):
        return getattr(self.cadre, method)(f'/api/{url}', data or {}, content_type='application/json')

    def assert_codes(self, method, url, data, allowed, refused):
        """`data` et `url` reçoivent l'élément autorisé puis l'élément refusé."""
        for target, code in ((refused[0], 403), (allowed[0], allowed[1])):
            response = self.send(method, url.format(target.id), data(target) if data else None)
            self.assertEqual(response.status_code, code, (method, url, target, response.content))

    def test_shifts(self):
        def body(unit):
            return {'care_unit': unit.id, 'shift_type': self.day.id, 'min_staff': 1,
                    'start_datetime': '2027-06-10T07:00', 'end_datetime': '2027-06-10T15:00'}

        self.assert_codes('post', 'shifts/', body, (self.my_unit, 201), (self.unit,))
        self.assert_codes('patch', 'shifts/{}/', lambda s: {'min_staff': 2}, (self.my_shift, 200), (self.other_shift,))
        # Ni déplacer sa garde vers un autre service
        response = self.send('patch', f'shifts/{self.my_shift.id}/', {'care_unit': self.unit.id})
        self.assertEqual(response.status_code, 403)
        self.assert_codes('delete', 'shifts/{}/', None, (self.my_shift, 204), (self.other_shift,))
        self.assertEqual(self.send('get', f'shifts/{self.other_shift.id}/').status_code, 200)   # lecture permise

    def test_assignments(self):
        self.assert_codes('post', 'assignments/', lambda s: {'staff': self.mine.id, 'shift': s.id},
                          (self.my_shift, 201), (self.other_shift,))
        Shift.objects.update(min_staff=1)
        for shift in (self.my_shift, self.other_shift):
            ShiftAssignment.objects.create(staff=self.other, shift=shift)
        extra, foreign = (ShiftAssignment.objects.get(staff=self.other, shift=s)
                          for s in (self.my_shift, self.other_shift))
        self.assert_codes('delete', 'assignments/{}/', None, (extra, 204), (foreign,))

    def test_absences(self):
        kind = AbsenceType.objects.create(name='Maladie')

        def body(person):
            return {'staff': person.id, 'absence_type': kind.id,
                    'start_date': '2027-06-07', 'expected_end_date': '2027-06-08'}

        self.assert_codes('post', 'absences/', body, (self.mine, 201), (self.other,))
        mine = Absence.objects.get(staff=self.mine)
        foreign = Absence.objects.create(
            staff=self.other, absence_type=kind, start_date=MONDAY, expected_end_date=MONDAY)
        self.assertEqual(self.send('patch', f'absences/{mine.id}/', {'staff': self.other.id}).status_code, 403)
        self.assert_codes('patch', 'absences/{}/', lambda a: {'is_planned': False}, (mine, 200), (foreign,))
        self.assert_codes('delete', 'absences/{}/', None, (mine, 204), (foreign,))

    def test_certifications(self):
        cert = Certification.objects.create(name='RCP')

        def body(person):
            return {'staff': person.id, 'certification': cert.id, 'obtained_date': '2026-01-01'}

        self.assert_codes('post', 'staff-certifications/', body, (self.mine, 201), (self.other,))
        mine = StaffCertification.objects.get(staff=self.mine)
        foreign = StaffCertification.objects.create(
            staff=self.other, certification=cert, obtained_date=date(2026, 1, 1))
        self.assert_codes('patch', 'staff-certifications/{}/', lambda c: {'obtained_date': '2026-02-01'},
                          (mine, 200), (foreign,))
        self.assert_codes('delete', 'staff-certifications/{}/', None, (mine, 204), (foreign,))

    def test_enrollments(self):
        session = TrainingSession.objects.create(
            training=Training.objects.create(title='RCP'), start_date=MONDAY,
            end_date=MONDAY + timedelta(days=1), capacity=5)
        self.assert_codes('post', 'enrollments/', lambda s: {'session': session.id, 'staff': s.id},
                          (self.mine, 201), (self.other,))
        mine = Enrollment.objects.get(staff=self.mine)
        foreign = Enrollment.objects.create(session=session, staff=self.other, status=Enrollment.REQUESTED)
        for action in ('confirm', 'refuse'):
            self.assertEqual(self.send('post', f'enrollments/{foreign.id}/{action}/').status_code, 403)
        self.assert_codes('delete', 'enrollments/{}/', None, (mine, 204), (foreign,))

    def test_auto_planning_stays_in_the_service(self):
        body = {'start_date': '2027-06-07', 'end_date': '2027-06-13'}
        result = self.send('post', 'plannings/generate/', body).json()
        self.assertEqual([(a['staff_id'], a['shift_id']) for a in result['preview']],
                         [(self.mine.id, self.my_shift.id)])
        self.assertEqual(result['unfilled_count'], 0)
        saved = self.send('post', 'plannings/save/', {'assignments': [
            *result['preview'], self.item(self.mine, self.other_shift)]}).json()
        self.assertEqual((saved['count'], len(saved['rejected'])), (1, 1))
        self.assertIn('service', saved['rejected'][0]['reasons'][0])

    def test_cadre_without_service_manages_the_hospital(self):
        user = get_user_model().objects.create_user('general')
        Account.objects.create(user=user, role='cadre')
        self.cadre.force_login(user)
        response = self.send('post', 'assignments/', {'staff': self.other.id, 'shift': self.other_shift.id})
        self.assertEqual(response.status_code, 201)
