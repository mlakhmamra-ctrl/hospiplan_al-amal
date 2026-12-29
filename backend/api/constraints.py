"""
constraints.py — HospiPlan Phase 2
Validation des CONTRAINTES DURES avant toute affectation.

Chaque fonction retourne (ok: bool, message: str).
check_all_hard_constraints() appelle tout et lève une ValidationError
avec la liste de toutes les violations détectées.
"""
from datetime import date, datetime, time, timedelta, timezone

from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q

from .models import (
    Absence,
    Certification,
    CertificationDependency,
    Preference,
    Rule,
    Shift,
    ShiftAssignment,
    ShiftRequiredCertification,
    Staff,
    StaffCertification,
)

# ─────────────────────────────────────────────────────────────
# Helpers
# ─────────────────────────────────────────────────────────────

def on_days(field, first=None, last=None):
    """
    Filtre des gardes qui commencent entre deux jours inclus.

    Les colonnes SQL n'ont pas de fuseau : `__date` leur retirerait une heure et
    classerait une garde de minuit la veille.
    """
    bounds = {}
    if first:
        bounds[f'{field}__gte'] = datetime.combine(first, time.min, tzinfo=timezone.utc)
    if last:
        bounds[f'{field}__lt'] = datetime.combine(last + timedelta(days=1), time.min, tzinfo=timezone.utc)
    return bounds


def in_force(ref_date: date, start: str, end: str) -> Q:
    """Période sans fin, ou qui contient encore `ref_date`."""
    return Q(**{f'{start}__lte': ref_date}) & (Q(**{f'{end}__isnull': True}) | Q(**{f'{end}__gte': ref_date}))


def get_rule_value(rule_type: str, ref_date: date | None = None) -> float | None:
    """Lit une règle depuis la table `rule` (configurable)."""
    if ref_date is None:
        ref_date = date.today()
    rule = Rule.objects.filter(
        in_force(ref_date, 'valid_from', 'valid_to'), rule_type=rule_type).order_by('-valid_from').first()
    return float(rule.value) if rule else None


def get_all_implied_certifications(cert_ids: list[int]) -> set[int]:
    """
    Pour une liste d'IDs de certifs possédées, retourne l'ensemble
    incluant ces certifs et tous leurs prérequis (récursif).
    Ex: Si 'Réa Avancée' nécessite 'Réa de base', et que staff a 'Réa Avancée',
    cette fonction retourne les deux.
    """
    all_certs = set(cert_ids)
    to_check = list(cert_ids)

    while to_check:
        current_id = to_check.pop()
        # On cherche les prérequis de cette certification (hiérarchie)
        # La table certification_dependency lie parent -> required
        dependencies = CertificationDependency.objects.filter(
            parent_cert_id=current_id
        ).values_list('required_cert_id', flat=True)

        for dep_id in dependencies:
            if dep_id not in all_certs:
                all_certs.add(dep_id)
                to_check.append(dep_id)
    return all_certs


# ─────────────────────────────────────────────────────────────
# CD-01 : Soignant actif
# ─────────────────────────────────────────────────────────────
def check_staff_active(staff: Staff) -> tuple[bool, str]:
    if not staff.is_active:
        return False, f"{staff} est inactif(ve) et ne peut pas être affecté(e)."
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-02 : Absence déclarée
# ─────────────────────────────────────────────────────────────
def check_not_absent(staff: Staff, shift: Shift) -> tuple[bool, str]:
    shift_date = shift.start_datetime.date()
    # actual_end_date si disponible, sinon expected_end_date
    ab = Absence.objects.filter(
        Q(actual_end_date__gte=shift_date)
        | Q(actual_end_date__isnull=True, expected_end_date__gte=shift_date),
        staff=staff, start_date__lte=shift_date,
    ).select_related('absence_type').first()
    if ab:
        return False, (
            f"{staff} est absent(e) du {ab.start_date} au "
            f"{ab.actual_end_date or ab.expected_end_date} ({ab.absence_type.name})."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-03 : Chevauchement de créneaux
# ─────────────────────────────────────────────────────────────
def check_no_overlap(staff: Staff, shift: Shift) -> tuple[bool, str]:
    overlapping = ShiftAssignment.objects.filter(
        staff=staff,
        shift__start_datetime__lt=shift.end_datetime,
        shift__end_datetime__gt=shift.start_datetime,
    ).exclude(shift=shift).select_related('shift__care_unit__service').first()
    if overlapping:
        conflicting = overlapping.shift
        return False, (
            f"{staff} est déjà affecté(e) à '{conflicting}' "
            f"({conflicting.start_datetime:%d/%m %H:%M}–{conflicting.end_datetime:%H:%M}), "
            "ce qui chevauche ce créneau."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-04 : Certifications requises (avec gestion de la hiérarchie)
# ─────────────────────────────────────────────────────────────
def check_certifications(staff: Staff, shift: Shift) -> tuple[bool, str]:
    shift_date = shift.start_datetime.date()
    required_ids = list(
        ShiftRequiredCertification.objects.filter(shift=shift)
        .values_list('certification_id', flat=True)
    )
    if not required_ids:
        return True, ""

    # 1. Récupérer les certifs valides du soignant à la date T
    owned_valid_ids = set(
        StaffCertification.objects.filter(
            staff=staff,
            obtained_date__lte=shift_date,
        ).filter(
            Q(expiration_date__isnull=True) | Q(expiration_date__gt=shift_date)
        ).values_list('certification_id', flat=True)
    )

    # 2. Étendre aux certifs implicites (hiérarchie)
    # Si je possède "Réa Avancée", j'ai implicitement "Réa de Base"
    all_owned_ids = get_all_implied_certifications(list(owned_valid_ids))

    missing_ids = set(required_ids) - all_owned_ids
    if missing_ids:
        missing_names = list(
            Certification.objects.filter(id__in=missing_ids).values_list('name', flat=True)
        )
        return False, (
            f"{staff} ne possède pas (ou a une certification expirée) : "
            f"{', '.join(missing_names)}."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-05 : Repos minimum entre deux gardes
# ─────────────────────────────────────────────────────────────
def required_rest_hours(shift_type, ref_date: date, get_rule=get_rule_value) -> float:
    """Repos dû après une garde de ce type (0 = aucun repos exigé, ex. astreinte)."""
    if shift_type.rest_hours_required == 0:
        return 0
    if shift_type.night_shift:
        legal = get_rule('MIN_REST_AFTER_NIGHT', ref_date) or 12
    else:
        legal = get_rule('MIN_REST_HOURS', ref_date) or 11
    return max(shift_type.rest_hours_required, legal)


def check_rest_period(staff: Staff, shift: Shift) -> tuple[bool, str]:
    """Vérifie le repos avant la garde ET avant la garde suivante déjà planifiée."""
    assignments = ShiftAssignment.objects.filter(staff=staff).select_related(
        'shift__shift_type', 'shift__care_unit__service'
    )
    previous = assignments.filter(
        shift__end_datetime__lte=shift.start_datetime
    ).order_by('-shift__end_datetime').first()
    following = assignments.filter(
        shift__start_datetime__gte=shift.end_datetime
    ).order_by('shift__start_datetime').first()

    pairs = []
    if previous:
        pairs.append((previous.shift, shift))
    if following:
        pairs.append((shift, following.shift))

    for first, second in pairs:
        required_hours = required_rest_hours(first.shift_type, second.start_datetime.date())
        gap_hours = (second.start_datetime - first.end_datetime).total_seconds() / 3600
        if gap_hours < required_hours:
            return False, (
                f"Repos insuffisant pour {staff} : {gap_hours:.1f}h entre '{first}' "
                f"et '{second}', minimum requis : {required_hours}h."
            )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-06 : Quota hebdomadaire d'heures
# ─────────────────────────────────────────────────────────────
def check_weekly_hours(staff: Staff, shift: Shift) -> tuple[bool, str]:
    contract = staff.contracts.filter(end_date__isnull=True).first()
    if not contract:
        return True, ""   # pas de contrat actif → pas de plafond vérifiable

    # Semaine ISO contenant le shift
    shift_date = shift.start_datetime.date()
    week_start = shift_date - timedelta(days=shift_date.weekday())
    week_end   = week_start + timedelta(days=6)

    existing_hours = sum(
        (a.shift.end_datetime - a.shift.start_datetime).total_seconds() / 3600
        for a in ShiftAssignment.objects.filter(
            staff=staff,
            **on_days('shift__start_datetime', week_start, week_end),
        ).select_related('shift')
    )
    shift_hours = (shift.end_datetime - shift.start_datetime).total_seconds() / 3600
    total_hours = existing_hours + shift_hours

    max_hours = contract.contract_type.max_hours_per_week * contract.workload_percent / 100
    if total_hours > max_hours:
        return False, (
            f"Dépassement du quota hebdomadaire pour {staff} : "
            f"{total_hours:.1f}h > {max_hours:.1f}h autorisées (contrat {contract.workload_percent}%)."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-07 : Autorisation garde de nuit selon contrat
# ─────────────────────────────────────────────────────────────
def check_night_shift_allowed(staff: Staff, shift: Shift) -> tuple[bool, str]:
    if not shift.shift_type.night_shift:
        return True, ""

    contract = staff.contracts.filter(end_date__isnull=True).select_related('contract_type').first()
    if contract and not contract.contract_type.night_shift_allowed:
        return False, (
            f"{staff} (contrat '{contract.contract_type.name}') "
            "n'est pas autorisé(e) à effectuer des gardes de nuit."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-08 : Contraintes impératives déclarées (Preference)
# ─────────────────────────────────────────────────────────────
def hard_preference_violation(pref: Preference, shift: Shift) -> str | None:
    """Message de violation si la préférence impérative interdit cette garde."""
    ptype = (pref.type or '').upper()
    if ptype == 'REFUS_NUIT' and shift.shift_type.night_shift:
        return pref.description or "Refus des gardes de nuit déclaré."
    if ptype == 'REFUS_WEEKEND' and shift.shift_type.weekend_shift:
        return pref.description or "Refus des week-ends déclaré."
    if ptype == 'REFUS_VENDREDI' and shift.start_datetime.weekday() == 4:
        return pref.description or "Contrainte impérative vendredi."
    return None


def check_hard_preferences(staff: Staff, shift: Shift) -> tuple[bool, str]:
    shift_date = shift.start_datetime.date()

    hard_prefs = Preference.objects.filter(
        in_force(shift_date, 'start_date', 'end_date'), staff=staff, is_hard_constraint=True)

    violations = [
        msg for pref in hard_prefs if (msg := hard_preference_violation(pref, shift))
    ]
    if violations:
        return False, " | ".join(violations)
    return True, ""


# ─────────────────────────────────────────────────────────────
# CD-09 : Effectif maximal de la garde
# ─────────────────────────────────────────────────────────────
def check_max_staff(staff: Staff, shift: Shift) -> tuple[bool, str]:
    if shift.max_staff is None:
        return True, ""
    current = ShiftAssignment.objects.filter(shift=shift).count()
    if current >= shift.max_staff:
        return False, (
            f"Le poste '{shift}' est déjà plein "
            f"({current}/{shift.max_staff} soignants assignés)."
        )
    return True, ""


# ─────────────────────────────────────────────────────────────
# Point d'entrée unique
# ─────────────────────────────────────────────────────────────
def check_all_hard_constraints(staff: Staff, shift: Shift):
    """
    Vérifie toutes les contraintes dures.
    Lève django.core.exceptions.ValidationError avec la liste des violations.
    """
    checks = [
        check_staff_active(staff),
        check_not_absent(staff, shift),
        check_no_overlap(staff, shift),
        check_certifications(staff, shift),
        check_rest_period(staff, shift),
        check_weekly_hours(staff, shift),
        check_night_shift_allowed(staff, shift),
        check_hard_preferences(staff, shift),
        check_max_staff(staff, shift),
    ]

    violations = [msg for ok, msg in checks if not ok]
    if violations:
        raise ValidationError(violations)


def assign(staff_id: int, shift_id: int) -> ShiftAssignment:
    """
    Vérifie les contraintes puis crée l'affectation.

    Le soignant et la garde sont verrouillés : deux affectations simultanées ne
    peuvent ni dépasser l'effectif maximal, ni placer deux fois la même personne.
    """
    with transaction.atomic():
        staff = Staff.objects.select_for_update().get(pk=staff_id)
        shift = Shift.objects.select_for_update(of=('self',)).select_related(
            'shift_type', 'care_unit__service').get(pk=shift_id)
        check_all_hard_constraints(staff, shift)
        if ShiftAssignment.objects.filter(staff=staff, shift=shift).exists():
            raise ValidationError(f"{staff} est déjà affecté(e) à cette garde.")
        return ShiftAssignment.objects.create(staff=staff, shift=shift)


def check_assigned_staff(shift: Shift):
    """
    Après modification d'une garde : vérifie que chaque soignant déjà affecté
    peut encore l'assurer. À appeler dans une transaction, annulée en cas d'erreur.
    """
    team = list(Staff.objects.select_for_update().filter(assignments__shift=shift).order_by('id'))
    violations = []
    if shift.max_staff is not None and len(team) > shift.max_staff:
        violations.append(f"{len(team)} soignants sont déjà affectés, pour un maximum de {shift.max_staff}.")

    # Les affectations sont retirées le temps du contrôle : la garde serait en conflit avec elle-même
    savepoint = transaction.savepoint()
    ShiftAssignment.objects.filter(shift=shift).delete()
    for staff in team:
        try:
            check_all_hard_constraints(staff, shift)
        except ValidationError as exc:
            violations += [f"{staff} : {message}" for message in exc.messages]
    transaction.savepoint_rollback(savepoint)
    if violations:
        raise ValidationError(violations)
