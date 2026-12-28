from datetime import date, timedelta
from django.core.exceptions import ValidationError
from django.db import connection
from django.db.models import Count, Q, F
from rest_framework import generics, status
from rest_framework.decorators import api_view
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from .models import (
    Staff, Role, ContractType, Contract,
    Certification, StaffCertification,
    Service, CareUnit,
    ShiftType, Shift, ShiftAssignment,
    AbsenceType, Absence, PatientLoad, StaffLoan, Rule, Enrollment,
)
from .serializers import (
    StaffListSerializer, StaffDetailSerializer, StaffWriteSerializer,
    RoleSerializer, ContractTypeSerializer,
    CertificationSerializer, StaffCertificationSerializer,
    ServiceSerializer, CareUnitSerializer,
    ShiftTypeSerializer, ShiftListSerializer, ShiftWriteSerializer,
    ShiftAssignmentSerializer, ShiftAssignmentWriteSerializer,
    AbsenceTypeSerializer, AbsenceSerializer,
    RuleSerializer,
)
from .constraints import check_all_hard_constraints, check_not_absent
from .permissions import MANAGERS, visible_to


class StaffListCreate(generics.ListCreateAPIView):
    read_roles = MANAGERS

    def get_queryset(self):
        qs = Staff.objects.all()
        is_active = self.request.query_params.get('is_active')
        if is_active is not None:
            qs = qs.filter(is_active=is_active.lower() == 'true')
        service = self.request.query_params.get('service')
        if service:
            qs = qs.filter(
                service_assignments__service__name__icontains=service,
                service_assignments__end_date__isnull=True
            )
        return qs

    def get_serializer_class(self):
        return StaffWriteSerializer if self.request.method == 'POST' else StaffListSerializer

    def create(self, request, *args, **kwargs):
        serializer = StaffWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        staff = serializer.save()
        return Response(StaffDetailSerializer(staff).data, status=status.HTTP_201_CREATED)


class StaffRetrieveUpdateDestroy(generics.RetrieveUpdateDestroyAPIView):
    read_roles = MANAGERS
    queryset = Staff.objects.all()

    def get_serializer_class(self):
        if self.request.method in ('PUT', 'PATCH'):
            return StaffWriteSerializer
        return StaffDetailSerializer


class ShiftListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS

    def get_queryset(self):
        qs = Shift.objects.select_related('care_unit__service', 'shift_type')
        service = self.request.query_params.get('service')
        if service:
            qs = qs.filter(care_unit__service__name__icontains=service)
        from_date = self.request.query_params.get('from_date')
        to_date   = self.request.query_params.get('to_date')
        if from_date:
            qs = qs.filter(start_datetime__date__gte=from_date)
        if to_date:
            qs = qs.filter(start_datetime__date__lte=to_date)
        return qs

    def get_serializer_class(self):
        return ShiftWriteSerializer if self.request.method == 'POST' else ShiftListSerializer

    def create(self, request, *args, **kwargs):
        ser = ShiftWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        shift = ser.save()
        return Response(ShiftListSerializer(shift).data, status=status.HTTP_201_CREATED)


class ShiftRetrieveUpdateDestroy(generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS

    queryset = Shift.objects.select_related('care_unit__service', 'shift_type')

    def get_serializer_class(self):
        return ShiftWriteSerializer if self.request.method in ('PUT', 'PATCH') else ShiftListSerializer


class ShiftAssignmentListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS

    def get_queryset(self):
        qs = ShiftAssignment.objects.select_related(
            'staff', 'shift__care_unit__service', 'shift__shift_type'
        )
        if shift_id := self.request.query_params.get('shift'):
            qs = qs.filter(shift_id=shift_id)
        if staff_id := self.request.query_params.get('staff'):
            qs = qs.filter(staff_id=staff_id)
        return qs

    def get_serializer_class(self):
        return ShiftAssignmentWriteSerializer if self.request.method == 'POST' else ShiftAssignmentSerializer

    def create(self, request, *args, **kwargs):
        ser = ShiftAssignmentWriteSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        staff = Staff.objects.get(pk=ser.validated_data['staff'].id)
        shift = Shift.objects.select_related('shift_type', 'care_unit__service').get(
            pk=ser.validated_data['shift'].id
        )
        try:
            check_all_hard_constraints(staff, shift)
        except ValidationError as exc:
            return Response(
                {'error': 'Contrainte(s) dure(s) violée(s)', 'violations': exc.messages},
                status=status.HTTP_409_CONFLICT,
            )
        assignment = ser.save()
        return Response(ShiftAssignmentSerializer(assignment).data, status=status.HTTP_201_CREATED)


class ShiftAssignmentDestroy(generics.DestroyAPIView):
    write_roles = MANAGERS

    queryset = ShiftAssignment.objects.all()

    def destroy(self, request, *args, **kwargs):
        instance = self.get_object()
        shift = instance.shift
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


def absence_conflicts(absence):
    """Gardes déjà attribuées au soignant pendant son absence."""
    end = absence.actual_end_date or absence.expected_end_date
    assignments = ShiftAssignment.objects.filter(
        staff=absence.staff_id,
        shift__start_datetime__date__range=(absence.start_date, end),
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
        return qs


class AbsenceRetrieveUpdateDestroy(AbsenceConflictsMixin, generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS
    serializer_class = AbsenceSerializer

    def get_queryset(self):
        return visible_to(self.request.user, Absence.objects.select_related('staff', 'absence_type'))

    def _check_not_training(self, absence):
        if Enrollment.objects.filter(absence=absence).exists():
            raise SerializerError({
                'detail': 'Cette absence est liée à une formation : modifiez-la depuis la page Formations.'})

    def perform_update(self, serializer):
        self._check_not_training(serializer.instance)
        serializer.save()

    def perform_destroy(self, instance):
        self._check_not_training(instance)
        instance.delete()


class RoleList(generics.ListAPIView):
    queryset = Role.objects.all()
    serializer_class = RoleSerializer

class ContractTypeList(generics.ListAPIView):
    queryset = ContractType.objects.all()
    serializer_class = ContractTypeSerializer

class CertificationList(generics.ListCreateAPIView):
    write_roles = MANAGERS
    queryset = Certification.objects.order_by('name')
    serializer_class = CertificationSerializer

class ServiceList(generics.ListAPIView):
    queryset = Service.objects.all()
    serializer_class = ServiceSerializer

class CareUnitList(generics.ListAPIView):
    def get_queryset(self):
        qs = CareUnit.objects.select_related('service')
        if svc := self.request.query_params.get('service'):
            qs = qs.filter(service__name__icontains=svc)
        return qs
    serializer_class = CareUnitSerializer

class ShiftTypeList(generics.ListAPIView):
    queryset = ShiftType.objects.all()
    serializer_class = ShiftTypeSerializer

class AbsenceTypeList(generics.ListAPIView):
    queryset = AbsenceType.objects.all()
    serializer_class = AbsenceTypeSerializer

class RuleList(generics.ListAPIView):
    queryset = Rule.objects.all()
    serializer_class = RuleSerializer


@api_view(['GET'])
def dashboard(request):
    today = date.today()
    next7 = today + timedelta(days=7)

    total_staff = Staff.objects.filter(is_active=True).count()

    absent_today = Absence.objects.filter(
        start_date__lte=today
    ).filter(
        Q(actual_end_date__gte=today) |
        Q(actual_end_date__isnull=True, expected_end_date__gte=today)
    ).count()

    shifts_week  = Shift.objects.filter(start_datetime__date__range=(today, next7))
    total_week   = shifts_week.count()
    uncovered    = shifts_week.annotate(assigned=Count('assignments')).filter(assigned__lt=F('min_staff')).count()

    services = list(Service.objects.values('id', 'name', 'criticality_level'))

    return Response({
        'total_staff_actif':       total_staff,
        'absents_aujourd_hui':     absent_today,
        'gardes_cette_semaine':    total_week,
        'gardes_non_couvertes_7j': uncovered,
        'services':                services,
    })


# ═══════════════════════════════════════════════════════════════
# NOUVEAUX ENDPOINTS — Création soignant complet
# ═══════════════════════════════════════════════════════════════

from .models import StaffRole, StaffServiceAssignment
from rest_framework.serializers import ModelSerializer, PrimaryKeyRelatedField, Serializer, ValidationError as SerializerError

class StaffRoleWriteSerializer(Serializer):
    """
    Serializer explicite : staff_role a une clé composite (staff, role) que
    ModelSerializer ne sait pas gérer.
    """
    staff = PrimaryKeyRelatedField(queryset=Staff.objects.all())
    role = PrimaryKeyRelatedField(queryset=Role.objects.all())

    def validate(self, attrs):
        if StaffRole.objects.filter(**attrs).exists():
            raise SerializerError({'detail': 'Ce soignant a déjà ce rôle.'})
        return attrs

    def create(self, validated_data):
        # bulk_create force un INSERT : save() écraserait un autre rôle du soignant
        return StaffRole.objects.bulk_create([StaffRole(**validated_data)])[0]

    def to_representation(self, instance):
        return {'staff': instance.staff_id, 'role': instance.role_id}

class ContractWriteSerializer(ModelSerializer):
    class Meta:
        model = Contract
        fields = ['staff', 'contract_type', 'start_date', 'end_date', 'workload_percent']

class ServiceAssignmentWriteSerializer(ModelSerializer):
    class Meta:
        model = StaffServiceAssignment
        fields = ['staff', 'service', 'start_date', 'end_date']

class StaffRoleCreate(generics.CreateAPIView):
    queryset = StaffRole.objects.all()
    serializer_class = StaffRoleWriteSerializer

class ContractCreate(generics.CreateAPIView):
    queryset = Contract.objects.all()
    serializer_class = ContractWriteSerializer

class StaffCertificationWriteSerializer(ModelSerializer):
    class Meta:
        model = StaffCertification
        fields = ['id', 'staff', 'certification', 'obtained_date', 'expiration_date']

    def validate(self, attrs):
        def value(name):
            return attrs.get(name, getattr(self.instance, name, None))

        if value('expiration_date') and value('expiration_date') <= value('obtained_date'):
            raise SerializerError({'expiration_date': "L'expiration doit être postérieure à l'obtention."})
        others = StaffCertification.objects.filter(
            staff=value('staff'), certification=value('certification'))
        if not self.instance and others.exists():
            raise SerializerError({'detail': 'Ce soignant a déjà cette certification : renouvelez-la.'})
        return attrs


class CertificationPagination(PageNumberPagination):
    page_size_query_param = 'page_size'
    max_page_size = 10000

class StaffCertificationListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS
    pagination_class = CertificationPagination

    def get_queryset(self):
        return visible_to(
            self.request.user, StaffCertification.objects.select_related('staff', 'certification')
        ).order_by('staff__last_name', 'staff__first_name', 'certification__name', 'id')
    
    def get_serializer_class(self):
        if self.request.method == 'POST':
            return StaffCertificationWriteSerializer
        return StaffCertificationSerializer


class StaffCertificationUpdateDestroy(generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS
    serializer_class = StaffCertificationWriteSerializer

    def get_queryset(self):
        return visible_to(self.request.user, StaffCertification.objects.all())


from .engine_ga import HospiGA, save_planning
from rest_framework.views import APIView

class PlanningGenerateView(APIView):
    write_roles = MANAGERS

    def post(self, request):
        start_date_str = request.data.get('start_date')
        end_date_str   = request.data.get('end_date')
        
        if not start_date_str or not end_date_str:
            return Response({'error': 'Dates requises'}, status=400)
            
        try:
            start_date = date.fromisoformat(start_date_str)
            end_date   = date.fromisoformat(end_date_str)
        except ValueError:
            return Response({'error': 'Format de date invalide (YYYY-MM-DD)'}, status=400)

        # Lancement du moteur GA
        engine = HospiGA(start_date, end_date)
        results, score = engine.run()
        
        return Response({
            'period': f"{start_date} au {end_date}",
            'score': score,
            'assignments_count': len(results),
            'unfilled_count': len(engine.target_shifts) - len(results),
            'preview': results
        })

class PlanningSaveView(APIView):
    write_roles = MANAGERS

    def post(self, request):
        assignments = request.data.get('assignments', [])
        if not isinstance(assignments, list) or not assignments:
            return Response({'error': 'Aucune affectation à enregistrer'}, status=400)

        created_count, rejected = save_planning(assignments)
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

class ServiceAssignmentCreate(generics.CreateAPIView):
    queryset = StaffServiceAssignment.objects.all()
    serializer_class = ServiceAssignmentWriteSerializer