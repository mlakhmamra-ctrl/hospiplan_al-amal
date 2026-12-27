"""
soft_constraints.py — HospiPlan Phase 3
Calcul de la FITNESS (Score de qualité) d'un planning.

L'objectif est de MINIMISER ce score.
Un score de 0 est un planning parfait.
"""
import math
from datetime import timedelta
from django.db.models import Q
from .models import Staff, Shift, ShiftAssignment, Preference, Rule


def get_rule(name, default):
    """Lit une règle de pondération ou de seuil depuis la base."""
    from .constraints import _get_rule_value
    val = _get_rule_value(name)
    return float(val) if val is not None else default


def evaluate_fitness(assignments_data, start_date, end_date, preloaded_data=None):
    """
    Calcule le score de pénalité global d'un ensemble d'affectations.
    `assignments_data` est une liste de dict: [{'staff_id': X, 'shift': ShiftObj}, ...]
    `preloaded_data`: Optionnel, dict contenant {'staff': [...], 'prefs': [...], 'rules': {...}}
    """
    penalty = 0.0
    
    # 1. Récupération des données (Cache ou DB)
    if preloaded_data:
        active_staff = preloaded_data['staff']
        soft_prefs   = preloaded_data['prefs']
        rules_cache  = preloaded_data['rules']
    else:
        active_staff = list(Staff.objects.filter(is_active=True).prefetch_related('contracts'))
        soft_prefs   = list(Preference.objects.filter(
            is_hard_constraint=False,
            start_date__lte=end_date,
        ).filter(Q(end_date__isnull=True) | Q(end_date__gte=start_date)))
        rules_cache  = {}

    def get_local_rule(name, default):
        if name in rules_cache: return rules_cache[name]
        return get_rule(name, default)

    # 2. Préparation des compteurs par soignant
    staff_workload = {s.id: 0.0 for s in active_staff}
    staff_night_seq = {s.id: [] for s in active_staff}

    for entry in assignments_data:
        sid = entry['staff_id']
        shift = entry['shift']
        duration = (shift.end_datetime - shift.start_datetime).total_seconds() / 3600
        staff_workload[sid] = staff_workload.get(sid, 0.0) + duration
        if shift.shift_type.night_shift:
            staff_night_seq[sid].append(shift.start_datetime.date())

    # ─────────────────────────────────────────────────────────────
    # PÉNALITÉ 1 : ÉQUITÉ
    # ─────────────────────────────────────────────────────────────
    equity_ratios = []
    weight_equity = get_local_rule('WEIGHT_EQUITY', 100.0)
    
    for s in active_staff:
        # Optimisation : on suppose que contracts est déjà pré-chargé
        contract = next((c for c in s.contracts.all() if c.end_date is None), None)
        if not contract: continue
        
        max_h = (contract.contract_type.max_hours_per_week * contract.workload_percent / 100.0)
        if max_h > 0:
            equity_ratios.append(staff_workload[s.id] / max_h)
    
    if len(equity_ratios) > 1:
        mean = sum(equity_ratios) / len(equity_ratios)
        std_dev = math.sqrt(sum((x - mean)**2 for x in equity_ratios) / len(equity_ratios))
        penalty += std_dev * weight_equity

    # ─────────────────────────────────────────────────────────────
    # PÉNALITÉ 2 : NUITS CONSÉCUTIVES
    # ─────────────────────────────────────────────────────────────
    max_consecutive_nights = int(get_local_rule('MAX_CONSECUTIVE_NIGHTS', 3))
    weight_nights = get_local_rule('WEIGHT_NIGHTS', 50.0)
    
    for sid, nights in staff_night_seq.items():
        if len(nights) <= max_consecutive_nights: continue
        nights.sort()
        consecutive = 1
        for i in range(len(nights) - 1):
            if nights[i+1] == nights[i] + timedelta(days=1):
                consecutive += 1
                if consecutive > max_consecutive_nights:
                    penalty += weight_nights * (consecutive - max_consecutive_nights)
            else:
                consecutive = 1

    # ─────────────────────────────────────────────────────────────
    # PÉNALITÉ 3 : PRÉFÉRENCES (Soft)
    # ─────────────────────────────────────────────────────────────
    weight_pref = get_local_rule('WEIGHT_PREFERENCE', 30.0)
    
    # Indexer les prefs par staff une seule fois (si pas déjà fait)
    if preloaded_data and 'prefs_by_staff' in preloaded_data:
        prefs_by_staff = preloaded_data['prefs_by_staff']
    else:
        prefs_by_staff = {}
        for p in soft_prefs:
            if p.staff_id not in prefs_by_staff: prefs_by_staff[p.staff_id] = []
            prefs_by_staff[p.staff_id].append(p)

    for entry in assignments_data:
        sid = entry['staff_id']
        shift = entry['shift']
        shift_date = shift.start_datetime.date()
        
        for pref in prefs_by_staff.get(sid, []):
            if pref.start_date <= shift_date and (not pref.end_date or pref.end_date >= shift_date):
                ptype = (pref.type or '').upper()
                is_night = shift.shift_type.night_shift
                is_morning = not is_night and shift.start_datetime.hour < 12
                if ptype == 'PREFERENCE_MATIN' and not is_morning:
                    penalty += weight_pref * 0.5
                elif ptype == 'PREFERENCE_NUIT' and not is_night:
                    penalty += weight_pref * 0.5
                elif ptype == 'REFUS_NUIT' and is_night:
                    penalty += weight_pref
                elif ptype == 'REFUS_WEEKEND' and shift.shift_type.weekend_shift:
                    penalty += weight_pref

    return round(penalty, 2)
