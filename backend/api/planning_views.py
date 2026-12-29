"""Gardes, affectations et auto-planning."""
from datetime import date, timedelta

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Count
from django.utils.dateparse import parse_date
from rest_framework import generics, serializers, status
from rest_framework.permissions import SAFE_METHODS
from rest_framework.response import Response
from rest_framework.views import APIView

from .constraints import assign, check_assigned_staff, check_not_absent, on_days
from .engine_ga import HospiGA, save_planning
from .models import Shift, ShiftAssignment
from .permissions import MANAGERS, managed_service_ids, require_service
from .serializers import (
    ShiftAssignmentSerializer,
    ShiftAssignmentWriteSerializer,
    ShiftListSerializer,
    ShiftWriteSerializer,
)

MAX_PLANNING_DAYS = 92


def violations_response(exc):
    return Response(
        {'error': 'Contrainte(s) dure(s) violée(s)', 'violations': exc.messages},
        status=status.HTTP_409_CONFLICT,
    )


class PeriodMixin:
    """Paramètres ?from_date= et ?to_date= (AAAA-MM-JJ, inclus)."""

    def _day(self, name):
        value = self.request.query_params.get(name)
        if not value:
            return None
        try:
            day = parse_date(value)
        except ValueError:
            day = None
        if day is None:
            raise serializers.ValidationError({name: 'Date invalide (AAAA-MM-JJ).'})
        return day

    def requested_days(self, field):
        return on_days(field, first=self._day('from_date'), last=self._day('to_date'))


class ShiftListCreate(PeriodMixin, generics.ListCreateAPIView):
    write_roles = MANAGERS

    def get_queryset(self):
        qs = Shift.objects.select_related('care_unit__service', 'shift_type').prefetch_related(
            'required_certifications__certification'
        ).annotate(assigned_total=Count('assignments')).order_by('start_datetime', 'id')
        service = self.request.query_params.get('service')
        if service:
            qs = qs.filter(care_unit__service__name__icontains=service)
        if staff_id := self.request.query_params.get('staff'):
            # Sous-requête : une jointure fausserait le nombre d'affectés
            qs = qs.filter(pk__in=ShiftAssignment.objects.filter(staff_id=staff_id).values('shift'))
        return qs.filter(**self.requested_days('start_datetime'))

    def get_serializer_class(self):
        return ShiftWriteSerializer if self.request.method == 'POST' else ShiftListSerializer

    def create(self, request, *args, **kwargs):
        ser = ShiftWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        require_service(request.user, ser.validated_data['care_unit'].service_id)
        shift = ser.save()
        return Response(ShiftListSerializer(shift).data, status=status.HTTP_201_CREATED)


class ShiftRetrieveUpdateDestroy(generics.RetrieveUpdateDestroyAPIView):
    # Changer l'un de ces champs peut rendre la garde impossible pour le personnel déjà affecté
    RULE_FIELDS = {
        'care_unit', 'shift_type', 'start_datetime', 'end_datetime', 'max_staff', 'required_certification_ids'}

    write_roles = MANAGERS
    queryset = Shift.objects.select_related('care_unit__service', 'shift_type')

    def get_serializer_class(self):
        return ShiftWriteSerializer if self.request.method in ('PUT', 'PATCH') else ShiftListSerializer

    def check_object_permissions(self, request, obj):
        super().check_object_permissions(request, obj)
        if request.method not in SAFE_METHODS:
            require_service(request.user, obj.care_unit.service_id)

    def perform_update(self, serializer):
        if unit := serializer.validated_data.get('care_unit'):
            require_service(self.request.user, unit.service_id)
        recheck = self.RULE_FIELDS & serializer.validated_data.keys()
        shift = serializer.save()
        if recheck:
            check_assigned_staff(Shift.objects.select_related('shift_type', 'care_unit__service').get(pk=shift.pk))

    def update(self, request, *args, **kwargs):
        try:
            with transaction.atomic():
                return super().update(request, *args, **kwargs)
        except ValidationError as exc:
            return violations_response(exc)


class ShiftAssignmentListCreate(PeriodMixin, generics.ListCreateAPIView):
    write_roles = MANAGERS

    def get_queryset(self):
        qs = ShiftAssignment.objects.select_related(
            'staff', 'shift__care_unit__service', 'shift__shift_type'
        ).order_by('-shift__start_datetime', 'id')
        if shift_id := self.request.query_params.get('shift'):
            qs = qs.filter(shift_id=shift_id)
        if staff_id := self.request.query_params.get('staff'):
            qs = qs.filter(staff_id=staff_id)
        return qs.filter(**self.requested_days('shift__start_datetime'))

    def get_serializer_class(self):
        return ShiftAssignmentWriteSerializer if self.request.method == 'POST' else ShiftAssignmentSerializer

    def create(self, request, *args, **kwargs):
        ser = ShiftAssignmentWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        staff, shift = ser.validated_data['staff'], ser.validated_data['shift']
        require_service(request.user, shift.care_unit.service_id)
        try:
            assignment = assign(staff.id, shift.id)
        except ValidationError as exc:
            return violations_response(exc)
        return Response(ShiftAssignmentSerializer(assignment).data, status=status.HTTP_201_CREATED)


class ShiftAssignmentDestroy(generics.DestroyAPIView):
    write_roles = MANAGERS
    queryset = ShiftAssignment.objects.select_related('staff', 'shift__care_unit')

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        shift = instance.shift
        require_service(request.user, shift.care_unit.service_id)
        current_count = shift.assignments.count()

        # Un soignant absent doit pouvoir être retiré : il ne compte plus dans l'effectif
        is_available, _ = check_not_absent(instance.staff, shift)
        if is_available and current_count <= shift.min_staff:
            return Response(
                {
                    'error': 'Violation du seuil de sécurité',
                    'message': (
                        f"Impossible de retirer ce soignant. Le service nécessite au minimum "
                        f"{shift.min_staff} soignant(s) pour ce poste (actuel: {current_count})."
                    )
                },
                status=status.HTTP_409_CONFLICT
            )

        return super().destroy(request, *args, **kwargs)


class PlanningPeriodSerializer(serializers.Serializer):
    start_date = serializers.DateField()
    end_date = serializers.DateField()

    def validate(self, attrs):
        if attrs['end_date'] < attrs['start_date']:
            raise serializers.ValidationError({'end_date': 'La fin ne peut pas précéder le début.'})
        if attrs['end_date'] - attrs['start_date'] >= timedelta(days=MAX_PLANNING_DAYS):
            raise serializers.ValidationError(
                {'end_date': f'La période ne peut pas dépasser {MAX_PLANNING_DAYS} jours.'})
        return attrs


class PlanningGenerateView(APIView):
    """Propose des affectations, sans rien enregistrer."""
    write_roles = MANAGERS

    def post(self, request):
        period = PlanningPeriodSerializer(data=request.data)
        period.is_valid(raise_exception=True)
        start_date: date = period.validated_data['start_date']
        end_date: date = period.validated_data['end_date']
        engine = HospiGA(start_date, end_date, service_ids=managed_service_ids(request.user))
        results, score = engine.run()
        return Response({
            'period': f"{start_date} au {end_date}",
            'score': score,
            'assignments_count': len(results),
            'unfilled_count': len(engine.target_shifts) - len(results),
            'preview': results,
        })


class PlanningSaveView(APIView):
    write_roles = MANAGERS

    def post(self, request):
        assignments = request.data.get('assignments', [])
        if not isinstance(assignments, list) or not assignments:
            return Response({'error': 'Aucune affectation à enregistrer'}, status=400)

        created_count, rejected = save_planning(assignments, managed_service_ids(request.user))
        if created_count == 0:
            return Response({
                'error': 'Aucune affectation enregistrée',
                'violations': list(dict.fromkeys(m for r in rejected for m in r['reasons'])),
                'rejected': rejected,
            }, status=status.HTTP_409_CONFLICT)
        return Response({
            'message': f"{created_count} affectation(s) enregistrée(s), {len(rejected)} refusée(s).",
            'count': created_count,
            'rejected': rejected,
        })
