"""Le fichier SQL s'installe et contient un planning réaliste, conforme aux règles."""
import random

from django.conf import settings
from django.db import connection
from django.db.models import Count, F
from django.test import TestCase
from django.utils import timezone

from ..constraints import check_all_hard_constraints, on_days
from ..models import Shift, ShiftAssignment, Staff

SAMPLE = 250


class DemoDataTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        sql = (settings.BASE_DIR.parent / 'SQL HOSPIPLAN.sql').read_text(encoding='utf-8')
        with connection.cursor() as cursor:
            cursor.execute(sql)

    def test_staff_names_are_realistic(self):
        staff = Staff.objects.filter(is_active=True)
        self.assertGreater(staff.count(), 150)
        self.assertFalse(staff.filter(last_name__regex=r'[0-9_]').exists())
        names = staff.values_list('first_name', 'last_name')
        self.assertEqual(len(set(names)), len(names))

    def test_planning_is_almost_complete(self):
        shifts = Shift.objects.filter(**on_days('start_datetime', first=timezone.localdate())).annotate(
            assigned=Count('assignments'))
        self.assertFalse(shifts.filter(assigned__gt=F('max_staff')).exists())
        self.assertFalse(shifts.exclude(assignments__staff__service_assignments__service=F(
            'care_unit__service')).filter(assigned__gt=0).exists())
        incomplete = shifts.filter(assigned__lt=F('min_staff')).count()
        self.assertTrue(0 < incomplete < shifts.count() * 0.1, incomplete)

    def test_assignments_respect_every_rule(self):
        future = ShiftAssignment.objects.filter(
            **on_days('shift__start_datetime', first=timezone.localdate())).order_by('id')
        ids = random.Random(1).sample(list(future.values_list('id', flat=True)), SAMPLE)
        for assignment in future.filter(id__in=ids).select_related(
                'staff', 'shift__shift_type', 'shift__care_unit__service'):
            # On retire l'affectation, on vérifie qu'elle serait acceptée, puis on la remet
            staff, shift = assignment.staff, assignment.shift
            assignment.delete()
            check_all_hard_constraints(staff, shift)
            ShiftAssignment.objects.create(staff=staff, shift=shift)
