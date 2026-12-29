"""Rôles, certifications et absences."""
from datetime import date

from ..models import (
    AbsenceType,
    Certification,
    Role,
    ShiftAssignment,
    StaffCertification,
    StaffRole,
)
from .base import PlanningTestCase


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
