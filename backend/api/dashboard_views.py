"""Tableaux de bord : rapport des responsables et accueil des soignants."""
from collections import Counter
from datetime import datetime, time, timedelta

from django.db.models import Count, Q
from django.utils import timezone
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .constraints import on_days
from .models import (
    Absence,
    Enrollment,
    Service,
    Shift,
    Staff,
    StaffCertification,
    StaffRole,
    StaffServiceAssignment,
)
from .permissions import MANAGERS, SOIGNANT, get_role, managed_service_ids, team_of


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
    managed = managed_service_ids(user)
    if managed:
        return services.filter(pk__in=managed), team_of(managed), True
    return services, Staff.objects.filter(is_active=True), False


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
