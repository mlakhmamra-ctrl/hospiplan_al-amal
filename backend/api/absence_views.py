"""Absences, avec la liste des gardes déjà attribuées sur la période."""
from rest_framework import generics
from rest_framework.serializers import ValidationError

from .constraints import on_days
from .models import Absence, Enrollment, ShiftAssignment
from .permissions import MANAGERS, TeamObjectMixin, limit_to_team, require_staff, visible_to
from .serializers import AbsenceSerializer


def absence_conflicts(absence):
    """Gardes déjà attribuées au soignant pendant son absence."""
    end = absence.actual_end_date or absence.expected_end_date
    assignments = ShiftAssignment.objects.filter(
        staff=absence.staff_id,
        **on_days('shift__start_datetime', absence.start_date, end),
    ).select_related('shift__care_unit__service', 'shift__shift_type').order_by('shift__start_datetime')
    return [
        {'assignment': a.id, 'shift': a.shift_id, 'shift_info': str(a.shift)} for a in assignments
    ]


class AbsenceConflictsMixin:
    """
    Une absence est toujours enregistrée (une maladie ne se refuse pas), mais la
    réponse liste les gardes déjà attribuées au soignant sur la période.
    """

    def _with_conflicts(self, response):
        response.data['conflicts'] = absence_conflicts(Absence.objects.get(pk=response.data['id']))
        return response

    def create(self, request, *args, **kwargs):
        return self._with_conflicts(super().create(request, *args, **kwargs))

    def update(self, request, *args, **kwargs):
        return self._with_conflicts(super().update(request, *args, **kwargs))


class AbsenceListCreate(AbsenceConflictsMixin, generics.ListCreateAPIView):
    write_roles = MANAGERS
    serializer_class = AbsenceSerializer

    def get_queryset(self):
        qs = visible_to(self.request.user, Absence.objects.select_related('staff', 'absence_type'))
        if staff_id := self.request.query_params.get('staff'):
            qs = qs.filter(staff_id=staff_id)
        return limit_to_team(self.request, qs)

    def perform_create(self, serializer):
        require_staff(self.request.user, serializer.validated_data['staff'].id)
        serializer.save()


class AbsenceRetrieveUpdateDestroy(AbsenceConflictsMixin, TeamObjectMixin, generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS
    serializer_class = AbsenceSerializer

    def get_queryset(self):
        return visible_to(self.request.user, Absence.objects.select_related('staff', 'absence_type'))

    def _check_not_training(self, absence):
        if Enrollment.objects.filter(absence=absence).exists():
            raise ValidationError({
                'detail': 'Cette absence est liée à une formation : modifiez-la depuis la page Formations.'})

    def perform_update(self, serializer):
        self._check_not_training(serializer.instance)
        super().perform_update(serializer)

    def perform_destroy(self, instance):
        self._check_not_training(instance)
        instance.delete()
