"""
soft_constraints.py — Qualité d'un planning (score à MINIMISER, 0 = parfait).

Trois défauts sont pénalisés : une charge de travail inégale, trop de nuits
d'affilée et les préférences non respectées.
"""
from collections import defaultdict
from datetime import timedelta
from math import sqrt

from django.db.models import Q

from .constraints import get_rule_value
from .models import Preference, Staff


def evaluate_fitness(assignments_data, start_date, end_date, preloaded_data=None):
    """
    `assignments_data` : [{'staff_id': X, 'shift': Shift}, ...]
    `preloaded_data` : données déjà chargées par le moteur, pour éviter toute requête.
    """
    data = preloaded_data or _load(start_date, end_date)

    def rule(name, default):
        if name in data['rules']:
            return data['rules'][name]
        if preloaded_data:
            return default   # le moteur a déjà chargé toutes les règles existantes
        value = get_rule_value(name)
        return default if value is None else value

    return round(
        _equity(assignments_data, data['staff']) * rule('WEIGHT_EQUITY', 100.0)
        + _extra_nights(assignments_data, int(rule('MAX_CONSECUTIVE_NIGHTS', 3))) * rule('WEIGHT_NIGHTS', 50.0)
        + _unmet_preferences(assignments_data, data['prefs_by_staff']) * rule('WEIGHT_PREFERENCE', 30.0),
        2,
    )


def _load(start_date, end_date):
    prefs_by_staff = defaultdict(list)
    for pref in Preference.objects.filter(
            Q(end_date__isnull=True) | Q(end_date__gte=start_date),
            is_hard_constraint=False, start_date__lte=end_date):
        prefs_by_staff[pref.staff_id].append(pref)
    return {
        'staff': list(Staff.objects.filter(is_active=True).prefetch_related('contracts__contract_type')),
        'prefs_by_staff': prefs_by_staff,
        'rules': {},
    }


def _equity(assignments_data, staff):
    """Écart type de la charge, en proportion du temps de travail de chacun."""
    hours = defaultdict(float)
    for entry in assignments_data:
        shift = entry['shift']
        hours[entry['staff_id']] += (shift.end_datetime - shift.start_datetime).total_seconds() / 3600
    ratios = []
    for person in staff:
        contract = next((c for c in person.contracts.all() if c.end_date is None), None)
        if contract and contract.workload_percent:
            max_hours = contract.contract_type.max_hours_per_week * contract.workload_percent / 100
            ratios.append(hours[person.id] / max_hours)
    if len(ratios) < 2:
        return 0
    mean = sum(ratios) / len(ratios)
    return sqrt(sum((r - mean) ** 2 for r in ratios) / len(ratios))


def _extra_nights(assignments_data, allowed):
    """Nuits au-delà du maximum d'affilée ; chaque nuit de plus compte davantage que la précédente."""
    nights = defaultdict(set)
    for entry in assignments_data:
        if entry['shift'].shift_type.night_shift:
            nights[entry['staff_id']].add(entry['shift'].start_datetime.date())
    extra = 0
    for days in nights.values():
        streak = 0
        for day in sorted(days):
            streak = streak + 1 if day - timedelta(days=1) in days else 1
            extra += max(0, streak - allowed)
    return extra


def _unmet_preferences(assignments_data, prefs_by_staff):
    total = 0
    for entry in assignments_data:
        shift = entry['shift']
        day = shift.start_datetime.date()
        is_night = shift.shift_type.night_shift
        is_morning = not is_night and shift.start_datetime.hour < 12
        unmet = {
            'PREFERENCE_MATIN': 0.5 * (not is_morning),
            'PREFERENCE_NUIT': 0.5 * (not is_night),
            'REFUS_NUIT': float(is_night),
            'REFUS_WEEKEND': float(shift.shift_type.weekend_shift),
        }
        for pref in prefs_by_staff.get(entry['staff_id'], ()):
            if pref.start_date <= day and (not pref.end_date or pref.end_date >= day):
                total += unmet.get((pref.type or '').upper(), 0)
    return total
