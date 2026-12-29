"""Formations : catalogue, sessions, inscriptions et attestations."""
from calendar import monthrange

from django.db import transaction
from django.db.models import Count, ProtectedError, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .absence_views import absence_conflicts
from .models import (
    Absence,
    AbsenceType,
    Enrollment,
    StaffCertification,
    Training,
    TrainingSession,
)
from .permissions import ALL_ROLES, MANAGERS, SOIGNANT, get_role, require_staff, visible_to

REQUESTED, CONFIRMED = Enrollment.REQUESTED, Enrollment.CONFIRMED


def fail(message):
    raise serializers.ValidationError({'detail': message})


def add_months(day, months):
    index = day.month - 1 + months
    year, month = day.year + index // 12, index % 12 + 1
    return day.replace(year=year, month=month, day=min(day.day, monthrange(year, month)[1]))


# ─── Serializers ───────────────────────────────────────────────

class TrainingSerializer(serializers.ModelSerializer):
    certification_name = serializers.CharField(
        source='certification.name', read_only=True, default=None)

    class Meta:
        model = Training
        fields = ['id', 'title', 'description', 'certification', 'certification_name', 'validity_months']


class SessionSerializer(serializers.ModelSerializer):
    training_title = serializers.CharField(source='training.title', read_only=True)
    certification_name = serializers.CharField(
        source='training.certification.name', read_only=True, default=None)
    confirmed_count = serializers.IntegerField(read_only=True)
    requested_count = serializers.IntegerField(read_only=True)

    class Meta:
        model = TrainingSession
        fields = ['id', 'training', 'training_title', 'certification_name', 'start_date', 'end_date',
                  'location', 'trainer', 'capacity', 'status', 'confirmed_count', 'requested_count']
        read_only_fields = ['status']

    def validate(self, attrs):
        def value(name):
            return attrs.get(name, getattr(self.instance, name, None))

        if value('end_date') < value('start_date'):
            raise serializers.ValidationError({'end_date': 'La fin ne peut pas précéder le début.'})
        return attrs


class EnrollmentSerializer(serializers.ModelSerializer):
    staff_name = serializers.CharField(source='staff.__str__', read_only=True)
    training_title = serializers.CharField(source='session.training.title', read_only=True)
    start_date = serializers.DateField(source='session.start_date', read_only=True)
    end_date = serializers.DateField(source='session.end_date', read_only=True)
    session_status = serializers.CharField(source='session.status', read_only=True)

    class Meta:
        model = Enrollment
        fields = ['id', 'session', 'staff', 'staff_name', 'training_title', 'start_date', 'end_date',
                  'session_status', 'status', 'attestation_number']
        read_only_fields = ['status', 'attestation_number']
        validators = []   # le doublon est vérifié dans la vue, avec un message clair


# ─── Règles ────────────────────────────────────────────────────

def lock_planned_session(pk):
    """Verrouille la session : deux inscriptions simultanées ne peuvent pas dépasser la capacité."""
    session = get_object_or_404(TrainingSession.objects.select_for_update(), pk=pk)
    if session.status != TrainingSession.PLANNED:
        fail("Cette session n'est plus modifiable : elle est terminée ou annulée.")
    return session


def check_capacity(session):
    if session.enrollments.filter(status=CONFIRMED).count() >= session.capacity:
        fail('Cette session est complète.')


def check_available(staff, start, end, exclude_absence=None):
    absence = Absence.objects.filter(staff=staff, start_date__lte=end).filter(
        Q(actual_end_date__gte=start) | Q(actual_end_date__isnull=True, expected_end_date__gte=start)
    ).exclude(pk=exclude_absence).select_related('absence_type').first()
    if absence:
        fail(f"{staff} est déjà absent(e) sur cette période ({absence.absence_type.name}).")


def confirm(enrollment, session):
    """Confirme l'inscription et bloque le planning du soignant. Retourne les gardes en conflit."""
    check_capacity(session)
    check_available(enrollment.staff, session.start_date, session.end_date)
    kind, _ = AbsenceType.objects.get_or_create(name='Formation', defaults={'impacts_quota': False})
    enrollment.absence = Absence.objects.create(
        staff=enrollment.staff, absence_type=kind, start_date=session.start_date,
        expected_end_date=session.end_date, is_planned=True)
    enrollment.status = CONFIRMED
    enrollment.save()
    return absence_conflicts(enrollment.absence)


def release_absence(enrollment):
    if enrollment.absence_id:
        Absence.objects.filter(pk=enrollment.absence_id).delete()
        enrollment.absence = None


def grant_certification(staff, training, day):
    """Attribue ou renouvelle la certification, sans jamais raccourcir sa validité."""
    if not training.certification_id:
        return
    expires = add_months(day, training.validity_months) if training.validity_months else None
    current = StaffCertification.objects.filter(
        staff=staff, certification=training.certification_id
    ).order_by('-obtained_date').first()
    if current is None:
        StaffCertification.objects.create(
            staff=staff, certification_id=training.certification_id,
            obtained_date=day, expiration_date=expires)
    elif current.expiration_date and (expires is None or expires > current.expiration_date):
        current.obtained_date = day
        current.expiration_date = expires
        current.save()


# ─── Catalogue ─────────────────────────────────────────────────

class TrainingListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS
    queryset = Training.objects.select_related('certification').order_by('title')
    serializer_class = TrainingSerializer


class TrainingDetail(generics.RetrieveUpdateDestroyAPIView):
    write_roles = MANAGERS
    queryset = Training.objects.select_related('certification')
    serializer_class = TrainingSerializer

    def perform_destroy(self, instance):
        try:
            instance.delete()
        except ProtectedError:
            fail('Cette formation a déjà des sessions : elle ne peut pas être supprimée.')


# ─── Sessions ──────────────────────────────────────────────────

def session_queryset():
    return TrainingSession.objects.select_related('training__certification').annotate(
        confirmed_count=Count('enrollments', filter=Q(
            enrollments__status__in=[CONFIRMED, Enrollment.ATTENDED, Enrollment.MISSED])),
        requested_count=Count('enrollments', filter=Q(enrollments__status=REQUESTED)),
    ).order_by('-start_date', '-id')


def session_response(pk, conflicts=(), status=200):
    data = SessionSerializer(session_queryset().get(pk=pk)).data
    return Response({**data, 'conflicts': list(conflicts)}, status=status)


class SessionListCreate(generics.ListCreateAPIView):
    write_roles = MANAGERS
    serializer_class = SessionSerializer

    def get_queryset(self):
        return session_queryset()

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        return session_response(serializer.save().pk, status=201)


class SessionDetail(generics.RetrieveUpdateAPIView):
    write_roles = MANAGERS
    serializer_class = SessionSerializer
    http_method_names = ['get', 'patch', 'head', 'options']

    def get_queryset(self):
        return session_queryset()

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        session = lock_planned_session(kwargs['pk'])
        serializer = self.get_serializer(session, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        session = serializer.save()
        confirmed = list(session.enrollments.filter(status=CONFIRMED).select_related('staff', 'absence'))
        if len(confirmed) > session.capacity:
            fail(f'{len(confirmed)} soignants sont déjà inscrits : la capacité ne peut pas être inférieure.')
        conflicts = []
        for enrollment in confirmed:
            check_available(
                enrollment.staff, session.start_date, session.end_date, enrollment.absence_id)
            if enrollment.absence:
                enrollment.absence.start_date = session.start_date
                enrollment.absence.expected_end_date = session.end_date
                enrollment.absence.save()
                conflicts += absence_conflicts(enrollment.absence)
        return session_response(session.pk, conflicts)


class SessionCancel(APIView):
    write_roles = MANAGERS

    @transaction.atomic
    def post(self, request, pk):
        session = lock_planned_session(pk)
        for enrollment in session.enrollments.filter(status=CONFIRMED):
            release_absence(enrollment)
            enrollment.save()
        session.status = TrainingSession.CANCELLED
        session.save()
        return session_response(pk)


class SessionComplete(APIView):
    """Clôture : enregistre les présences, délivre les attestations et les certifications."""
    write_roles = MANAGERS

    @transaction.atomic
    def post(self, request, pk):
        session = lock_planned_session(pk)
        today = timezone.localdate()
        if session.end_date > today:
            fail("La session n'est pas encore terminée.")
        confirmed = list(session.enrollments.filter(status=CONFIRMED).select_related('staff'))
        present = request.data.get('present')
        if not isinstance(present, list) or not set(map(str, present)) <= {str(e.id) for e in confirmed}:
            fail('Liste de présence invalide.')
        present = set(map(str, present))
        for enrollment in confirmed:
            if str(enrollment.id) in present:
                enrollment.status = Enrollment.ATTENDED
                enrollment.attestation_number = f'ATT-{session.end_date.year}-{enrollment.id:06d}'
                enrollment.attested_on = today
                grant_certification(enrollment.staff, session.training, session.end_date)
            else:
                enrollment.status = Enrollment.MISSED
            enrollment.save()
        session.enrollments.filter(status=REQUESTED).update(status=Enrollment.REFUSED)
        session.status = TrainingSession.COMPLETED
        session.save()
        return session_response(pk)


# ─── Inscriptions ──────────────────────────────────────────────

def enrollment_queryset(user):
    return visible_to(user, Enrollment.objects.select_related(
        'staff', 'session__training__certification')).order_by('-session__start_date', 'staff__last_name', 'id')


def enrollment_response(enrollment, conflicts=(), status=200):
    return Response({**EnrollmentSerializer(enrollment).data, 'conflicts': list(conflicts)}, status=status)


class EnrollmentListCreate(generics.ListCreateAPIView):
    """Un cadre inscrit directement un soignant ; un soignant fait une demande pour lui-même."""
    write_roles = ALL_ROLES
    serializer_class = EnrollmentSerializer

    def get_queryset(self):
        qs = enrollment_queryset(self.request.user)
        session = self.request.query_params.get('session', '')
        return qs.filter(session_id=session) if session.isdigit() else qs

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        data = {'session': request.data.get('session'), 'staff': request.data.get('staff')}
        is_soignant = get_role(request.user) == SOIGNANT
        if is_soignant:
            data['staff'] = request.user.account.staff_id
        serializer = self.get_serializer(data=data)
        serializer.is_valid(raise_exception=True)
        session = lock_planned_session(serializer.validated_data['session'].pk)
        staff = serializer.validated_data['staff']
        require_staff(request.user, staff.id)
        if not staff.is_active:
            fail(f'{staff} est inactif(ve).')
        if session.enrollments.filter(staff=staff).exists():
            fail('Ce soignant a déjà une inscription ou une demande pour cette session.')

        enrollment = Enrollment(session=session, staff=staff, status=REQUESTED)
        if is_soignant:
            if session.start_date <= timezone.localdate():
                fail('Cette session a déjà commencé.')
            check_capacity(session)
            enrollment.save()
            return enrollment_response(enrollment, status=201)
        return enrollment_response(enrollment, confirm(enrollment, session), status=201)


class EnrollmentDestroy(generics.DestroyAPIView):
    write_roles = ALL_ROLES

    def get_queryset(self):
        return enrollment_queryset(self.request.user)

    @transaction.atomic
    def perform_destroy(self, instance):
        require_staff(self.request.user, instance.staff_id)
        lock_planned_session(instance.session_id)
        if get_role(self.request.user) == SOIGNANT and instance.status != REQUESTED:
            fail("Seule une demande en attente peut être annulée. Contactez votre cadre de santé.")
        release_absence(instance)
        instance.delete()


class EnrollmentDecision(APIView):
    write_roles = MANAGERS
    accept = True

    @transaction.atomic
    def post(self, request, pk):
        enrollment = get_object_or_404(Enrollment.objects.select_related('staff'), pk=pk)
        require_staff(request.user, enrollment.staff_id)
        session = lock_planned_session(enrollment.session_id)
        enrollment.refresh_from_db()
        if enrollment.status == CONFIRMED:
            fail('Cette inscription est déjà confirmée.')
        if self.accept:
            return enrollment_response(enrollment, confirm(enrollment, session))
        enrollment.status = Enrollment.REFUSED
        enrollment.save()
        return enrollment_response(enrollment)


class AttestationView(APIView):
    def get(self, request, pk):
        enrollment = get_object_or_404(
            enrollment_queryset(request.user), pk=pk, status=Enrollment.ATTENDED)
        session = enrollment.session
        certification = session.training.certification
        return Response({
            'number': enrollment.attestation_number,
            'issued_on': enrollment.attested_on,
            'staff_name': str(enrollment.staff),
            'training_title': session.training.title,
            'certification_name': certification.name if certification else None,
            'start_date': session.start_date,
            'end_date': session.end_date,
            'location': session.location,
            'trainer': session.trainer,
        })
