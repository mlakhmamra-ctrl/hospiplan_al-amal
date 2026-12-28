from collections import Counter
from datetime import date, datetime, time, timedelta
from django.core.exceptions import ValidationError
from django.db import connection
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.dateparse import parse_date
from rest_framework import generics, status
from rest_framework.decorators import api_view
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response

from .models import (
    Staff, Role, StaffRole, ContractType, Contract,
    Certification, StaffCertification,
    Service, CareUnit, StaffServiceAssignment,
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
from .constraints import check_all_hard_constraints, check_not_absent, on_days
from .permissions import MANAGERS, SOIGNANT, get_role, managed_services, visible_to


def _team(service_ids):
    """Soignants actifs affectés aujourd'hui à ces services."""
    today = timezone.localdate()
    return Staff.objects.filter(is_active=True, pk__in=StaffServiceAssignment.objects.filter(
        Q(end_date__isnull=True) | Q(end_date__gte=today),
        service__in=service_ids, start_date__lte=today,
    ).values('staff'))


def _limit_to_team(request, queryset, field='staff__in'):
    """Avec ?equipe=1, un cadre ne reçoit que les soignants de ses services."""
    managed = [s.id for s in managed_services(request.user)] if request.query_params.get('equipe') else []
    return queryset.filter(**{field: _team(managed)}) if managed else queryset


class StaffListCreate(generics.ListCreateAPIView):
    read_roles = MANAGERS

    def get_queryset(self):
        qs = _limit_to_team(self.request, Staff.objects.all(), 'pk__in')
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
        qs = Shift.objects.select_related('care_unit__service', 'shift_type').prefetch_related(
            'required_certifications__certification'
        ).annotate(assigned_total=Count('assignments')).order_by('start_datetime', 'id')
        service = self.request.query_params.get('service')
        if service:
            qs = qs.filter(care_unit__service__name__icontains=service)
        if staff_id := self.request.query_params.get('staff'):
            # Sous-requête : une jointure fausserait le nombre d'affectés
            qs = qs.filter(pk__in=ShiftAssignment.objects.filter(staff_id=staff_id).values('shift'))
        from_date = self.request.query_params.get('from_date')
        to_date   = self.request.query_params.get('to_date')
        if from_date:
            qs = qs.filter(**on_days('start_datetime', first=parse_date(from_date)))
        if to_date:
            qs = qs.filter(**on_days('start_datetime', last=parse_date(to_date)))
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
        ).order_by('-shift__start_datetime', 'id')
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
        return _limit_to_team(self.request, qs)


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


def _wall_clock(value):
    """Heure locale de l'hôpital, sans fuseau (les colonnes SQL n'en ont pas)."""
    return timezone.localtime(value).replace(tzinfo=None) if timezone.is_aware(value) else value


DUTY_DAY_START = 7   # la journée de garde va de 7 h à 7 h le lendemain


def _now():
    return timezone.localtime().replace(tzinfo=None)


def _duty_day(now):
    """Avant 7 h, on est encore dans la journée de garde de la veille."""
    return (now - timedelta(hours=DUTY_DAY_START)).date()


def _day_shifts(day, shifts):
    """Gardes en cours à un moment de la journée de garde `day`."""
    begin = datetime.combine(day, time(DUTY_DAY_START))
    rows = [
        {**_describe_shift(s), 'assigned': s.assigned, 'min_staff': s.min_staff}
        for s in shifts.filter(**on_days('start_datetime', day - timedelta(days=1), day + timedelta(days=1)))
                       .select_related('care_unit__service', 'shift_type')
                       .order_by('care_unit__service__name', 'care_unit__name', 'start_datetime', 'id')
    ]
    return [r for r in rows if r['end'] > begin and r['start'] < begin + timedelta(days=1)]


def _describe_shift(shift):
    return {
        'id': shift.id,
        'service': shift.care_unit.service.name,
        'care_unit': shift.care_unit.name,
        'shift_type': shift.shift_type.name,
        'is_night': shift.shift_type.night_shift,
        'start': _wall_clock(shift.start_datetime),
        'end': _wall_clock(shift.end_datetime),
    }


def _to_follow(certifications, enrollments, today):
    """Compteurs du bloc « À suivre »."""
    return {
        'certifications_expired': certifications.filter(expiration_date__lte=today).count(),
        'certifications_soon':    certifications.filter(
            expiration_date__gt=today, expiration_date__lte=today + timedelta(days=60)).count(),
        'training_requests':      enrollments.filter(
            status=Enrollment.REQUESTED, session__status='planned').count(),
    }


def _personal_dashboard(user, today):
    """Accueil d'un soignant : uniquement ce qui le concerne."""
    staff_id = user.account.staff_id
    now = _now()
    duty_day = _duty_day(now)
    shifts = list(Shift.objects.filter(
        assignments__staff=staff_id,
        **on_days('start_datetime', today - timedelta(days=1), today + timedelta(days=30)),
    ).select_related('care_unit__service', 'shift_type').order_by('start_datetime', 'id'))
    mine = [_describe_shift(s) for s in shifts]
    upcoming = [s for s in mine if s['end'] > now]
    week = [s for s in mine if duty_day <= s['start'].date() <= duty_day + timedelta(days=6)]
    team = Staff.objects.filter(assignments__shift=upcoming[0]['id']).exclude(
        pk=staff_id).order_by('last_name', 'first_name') if upcoming else []
    absences = Absence.objects.filter(staff=staff_id).filter(
        Q(actual_end_date__gte=today) |
        Q(actual_end_date__isnull=True, expected_end_date__gte=today)
    ).select_related('absence_type').order_by('start_date')
    return {
        'scope':       'personal',
        'today':       today,
        'duty_day':    duty_day,
        'week':        [duty_day + timedelta(days=n) for n in range(7)],
        'week_shifts': week,
        'week_hours':  round(sum((s['end'] - s['start']).total_seconds() for s in week) / 3600, 1),
        'my_shifts':   upcoming[:5],
        'month_shifts': [s for s in mine if s['start'].date() >= duty_day],
        'team':        [str(s) for s in team],
        'absences':    [{
            'id': a.id, 'type': a.absence_type.name, 'start': a.start_date,
            'end': a.actual_end_date or a.expected_end_date,
        } for a in absences[:3]],
        **_to_follow(StaffCertification.objects.filter(staff=staff_id),
                     Enrollment.objects.filter(staff=staff_id), today),
    }


def _scope(user):
    """Services et soignants actifs visibles : tout l'hôpital, ou les services du cadre."""
    services = Service.objects.order_by('-criticality_level', 'name')
    managed = [s.id for s in managed_services(user)]
    if managed:
        return services.filter(pk__in=managed), _team(managed), True
    return services, Staff.objects.filter(is_active=True), False


@api_view(['GET'])
def shift_candidates(request, pk):
    """Jusqu'à 6 collègues du service qui peuvent vraiment prendre cette garde, les moins chargés d'abord."""
    services, _, _ = _scope(request.user)
    shift = get_object_or_404(
        Shift.objects.select_related('shift_type', 'care_unit__service'), pk=pk, care_unit__service__in=services)
    day = shift.start_datetime.date()
    monday = day - timedelta(days=day.weekday())
    busy = Counter(ShiftAssignment.objects.filter(
        **on_days('shift__start_datetime', monday, monday + timedelta(days=6))).values_list('staff', flat=True))
    team = _team([shift.care_unit.service_id]).exclude(assignments__shift=shift)

    free = []
    for person in sorted(team, key=lambda s: (busy[s.id], s.last_name, s.first_name)):
        try:
            check_all_hard_constraints(person, shift)
        except ValidationError:
            continue
        free.append(person)
        if len(free) == 6:
            break
    roles = {}
    for r in StaffRole.objects.filter(staff__in=free).select_related('role').order_by('role__name'):
        roles.setdefault(r.staff_id, r.role.name)
    return Response([{'id': s.id, 'name': str(s), 'role': roles.get(s.id, '')} for s in free])


shift_candidates.cls.read_roles = MANAGERS


@api_view(['GET'])
def report(request):
    """
    Données détaillées du rapport : le navigateur les regroupe et les filtre
    lui-même, pour qu'un clic sur un graphique mette à jour tous les autres.
    """
    days = {'28': 28, '84': 84}.get(request.query_params.get('days'), 7)
    today = timezone.localdate()
    last_day = today + timedelta(days=days - 1)
    services, staff, managed = _scope(request.user)
    names = {s.id: s.name for s in services}
    # Service actuel de chaque soignant
    service_of = {
        a.staff_id: names[a.service_id]
        for a in StaffServiceAssignment.objects.filter(
            Q(end_date__isnull=True) | Q(end_date__gte=today),
            service__in=list(names), start_date__lte=today).order_by('start_date', 'id')
    }
    members = set(staff.values_list('id', flat=True))

    shifts = [{
        'id': s.id, 'service': s.care_unit.service.name, 'unit': s.care_unit.name,
        'is_night': s.shift_type.night_shift, 'start': _wall_clock(s.start_datetime),
        'hours': (s.end_datetime - s.start_datetime).total_seconds() / 3600,
        'assigned': s.assigned, 'min': s.min_staff,
    } for s in Shift.objects.filter(
        care_unit__service__in=list(names), **on_days('start_datetime', today, last_day),
    ).annotate(assigned=Count('assignments')).select_related(
        'care_unit__service', 'shift_type').order_by('start_datetime', 'id')]

    absences = [{
        'id': a.id, 'staff': a.staff_id, 'name': str(a.staff), 'service': service_of.get(a.staff_id),
        'type': a.absence_type.name, 'start': a.start_date, 'end': a.actual_end_date or a.expected_end_date,
    } for a in Absence.objects.filter(start_date__lte=last_day).filter(
        Q(actual_end_date__gte=today) | Q(actual_end_date__isnull=True, expected_end_date__gte=today)
    ).select_related('staff', 'absence_type').order_by('start_date', 'id') if a.staff_id in members]

    roles, certifications = Counter(), Counter()
    for staff_id, role in StaffRole.objects.values_list('staff_id', 'role__name'):
        if staff_id in members:
            roles[service_of.get(staff_id), role] += 1
    for staff_id, end in StaffCertification.objects.values_list('staff_id', 'expiration_date'):
        if staff_id in members:
            state = 'valid' if end is None or end > today + timedelta(days=60) else 'soon' if end > today else 'expired'
            certifications[service_of.get(staff_id), state] += 1
    headcount = Counter(service_of.get(i) for i in members)

    return Response({
        'scope': 'service' if managed else 'hospital',
        'today': today, 'days': days, 'services': list(names.values()),
        'shifts': shifts, 'absences': absences,
        'staff': [{'service': s, 'count': n} for s, n in headcount.items()],
        'roles': [{'service': s, 'role': r, 'count': n} for (s, r), n in roles.items()],
        'certifications': [{'service': s, 'state': c, 'count': n} for (s, c), n in certifications.items()],
    })


report.cls.read_roles = MANAGERS


@api_view(['GET'])
def dashboard(request):
    """Tout l'hôpital pour l'administrateur, ses services pour un cadre, ses gardes pour un soignant."""
    today = timezone.localdate()
    if get_role(request.user) == SOIGNANT:
        return Response(_personal_dashboard(request.user, today))

    last_day = today + timedelta(days=6)
    services, staff, managed = _scope(request.user)

    absences = Absence.objects.filter(staff__in=staff, start_date__lte=today).filter(
        Q(actual_end_date__gte=today) |
        Q(actual_end_date__isnull=True, expected_end_date__gte=today)
    )
    shifts = Shift.objects.filter(
        care_unit__service__in=services.order_by()).annotate(assigned=Count('assignments'))

    coverage = {today + timedelta(days=n): {'total': 0, 'uncovered': 0} for n in range(7)}
    by_service = {s.id: {
        'id': s.id, 'name': s.name, 'criticality_level': s.criticality_level, 'total': 0, 'uncovered': 0,
    } for s in services}
    uncovered = []
    for shift in shifts.filter(
        **on_days('start_datetime', today, last_day)
    ).select_related('care_unit__service', 'shift_type').order_by('start_datetime', 'id'):
        day = coverage.get(_wall_clock(shift.start_datetime).date())
        if day is None:
            continue
        service = by_service[shift.care_unit.service_id]
        day['total'] += 1
        service['total'] += 1
        if shift.assigned < shift.min_staff:
            day['uncovered'] += 1
            service['uncovered'] += 1
            uncovered.append({**_describe_shift(shift), 'missing': shift.min_staff - shift.assigned})

    now = _now()
    duty_day = _duty_day(now)
    today_shifts = _day_shifts(duty_day, shifts)
    return Response({
        'scope':                   'service' if managed else 'hospital',
        'today':                   today,
        'total_staff_actif':       staff.count(),
        'absents_aujourd_hui':     absences.values('staff').distinct().count(),
        'absent_staff':            [{
            'id': a.id, 'name': str(a.staff), 'type': a.absence_type.name,
            'end': a.actual_end_date or a.expected_end_date,
        } for a in absences.select_related('staff', 'absence_type').order_by('expected_end_date', 'id')[:6]],
        'gardes_cette_semaine':    sum(d['total'] for d in coverage.values()),
        'gardes_non_couvertes_7j': len(uncovered),
        'services':                list(by_service.values()),
        'duty_day':                duty_day,
        'today_shifts':            today_shifts,
        'on_duty':                 sum(s['assigned'] for s in today_shifts if s['start'] <= now < s['end']),
        'coverage':                [{'date': d, **c} for d, c in coverage.items()],
        'uncovered':               uncovered[:6],
        **_to_follow(StaffCertification.objects.filter(staff__in=staff),
                     Enrollment.objects.filter(staff__in=staff), today),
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
        return _limit_to_team(self.request, visible_to(
            self.request.user, StaffCertification.objects.select_related('staff', 'certification')
        )).order_by('staff__last_name', 'staff__first_name', 'certification__name', 'id')
    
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