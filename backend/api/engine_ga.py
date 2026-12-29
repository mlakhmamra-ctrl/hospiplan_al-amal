"""
engine_ga.py — Auto-planning par ALGORITHME GÉNÉTIQUE.

Toutes les données sont chargées une seule fois : aucune requête n'est faite
pendant l'optimisation. Un « individu » est une liste qui donne, pour chaque
place à pourvoir, l'identifiant du soignant proposé (None si personne ne convient).
"""
import random
from collections import defaultdict
from datetime import timedelta

from django.core.exceptions import ValidationError
from django.db.models import Q

from .constraints import (
    assign,
    get_rule_value,
    hard_preference_violation,
    on_days,
    required_rest_hours,
)
from .models import (
    Absence,
    CertificationDependency,
    Preference,
    Rule,
    Shift,
    ShiftAssignment,
    ShiftRequiredCertification,
    Staff,
    StaffCertification,
)
from .permissions import team_of
from .soft_constraints import evaluate_fitness

MUTATION_RATE = 0.2
PARENTS = 10                # les parents sont tirés parmi les meilleurs plannings
UNFILLED_PENALTY = 1000     # une place vide coûte plus que tout défaut de confort


def _week_start(day):
    return day - timedelta(days=day.weekday())


def _duration(shift):
    return (shift.end_datetime - shift.start_datetime).total_seconds() / 3600


def _active_contract(staff):
    """Contrat en cours (les contrats doivent être préchargés)."""
    return next((c for c in staff.contracts.all() if c.end_date is None), None)


def _group(rows, key):
    groups = defaultdict(list)
    for row in rows:
        groups[key(row)].append(row)
    return groups


class _Roster:
    """Gardes déjà attribuées à chaque soignant, pour vérifier les contraintes dynamiques."""

    def __init__(self, engine):
        self.engine = engine
        self.added = defaultdict(list)    # staff_id -> [Shift]
        self.hours = defaultdict(float)   # (staff_id, lundi) -> heures ajoutées

    def can_add(self, staff_id, shift):
        engine = self.engine
        key = (staff_id, _week_start(shift.start_datetime.date()))
        max_hours = engine.max_hours.get(staff_id)
        if max_hours is not None:
            hours = engine.base_hours.get(key, 0) + self.hours.get(key, 0) + _duration(shift)
            if hours > max_hours:
                return False
        planned = (*engine.base_shifts.get(staff_id, ()), *self.added.get(staff_id, ()))
        return all(engine.compatible(other, shift) for other in planned)

    def add(self, staff_id, shift):
        self.added[staff_id].append(shift)
        self.hours[staff_id, _week_start(shift.start_datetime.date())] += _duration(shift)


class HospiGA:
    """
    `service_ids` limite les gardes à pourvoir et les soignants proposés à ces
    services (cadre de santé) ; None = tout l'hôpital.
    """

    def __init__(self, start_date, end_date, population_size=30, generations=20, service_ids=None):
        self.start_date = start_date
        self.end_date = end_date
        self.pop_size = population_size
        self.generations = generations
        self._rule_cache = {}
        self._compatible_cache = {}

        self._load_staff(service_ids)
        self._load_target_shifts(service_ids)
        self._load_existing_assignments()
        self._load_preferences_and_rules()

        self.eligible_map = {
            shift.id: [s.id for s in self.all_staff if self._is_eligible(s, shift)]
            for shift in self.target_shifts
        }
        # Les places ayant le moins de candidats sont pourvues en premier
        self.fill_order = sorted(
            range(len(self.target_shifts)),
            key=lambda i: len(self.eligible_map[self.target_shifts[i].id]),
        )

    # ─── Chargement ────────────────────────────────────────────

    def _load_staff(self, service_ids):
        staff = Staff.objects.filter(is_active=True) if service_ids is None else team_of(service_ids)
        self.all_staff = list(staff.prefetch_related('contracts__contract_type'))
        self.staff_by_id = {s.id: s for s in self.all_staff}

        # Plafond hebdomadaire selon le contrat actif
        self.max_hours = {
            s.id: contract.contract_type.max_hours_per_week * contract.workload_percent / 100
            for s in self.all_staff if (contract := _active_contract(s))
        }
        self.absences_by_staff = _group(Absence.objects.filter(
            Q(actual_end_date__gte=self.start_date)
            | Q(actual_end_date__isnull=True, expected_end_date__gte=self.start_date),
            start_date__lte=self.end_date,
        ), lambda a: a.staff_id)
        self.certifications_by_staff = _group(
            StaffCertification.objects.filter(staff__is_active=True), lambda c: c.staff_id)
        self.implied_certifications = defaultdict(list)   # certification -> prérequis
        for parent, required in CertificationDependency.objects.values_list('parent_cert_id', 'required_cert_id'):
            self.implied_certifications[parent].append(required)

    def _load_target_shifts(self, service_ids):
        shifts = Shift.objects.filter(**on_days('start_datetime', self.start_date, self.end_date))
        if service_ids is not None:
            shifts = shifts.filter(care_unit__service__in=service_ids)
        shifts = list(shifts.select_related('shift_type', 'care_unit__service').prefetch_related('assignments'))

        self.required_certifications = defaultdict(set)
        for shift_id, certification_id in ShiftRequiredCertification.objects.filter(
                shift__in=shifts).values_list('shift_id', 'certification_id'):
            self.required_certifications[shift_id].add(certification_id)

        # Une entrée par place vide
        self.target_shifts = [
            shift for shift in shifts for _ in range(shift.min_staff - len(shift.assignments.all()))
        ]

    def _load_existing_assignments(self):
        """Affectations existantes, avec une semaine de marge pour les repos et les plafonds."""
        self.base_shifts = defaultdict(list)
        self.base_hours = defaultdict(float)
        nearby = {s.id: s for s in Shift.objects.filter(**on_days(
            'start_datetime',
            _week_start(self.start_date) - timedelta(days=7),
            _week_start(self.end_date) + timedelta(days=13),
        )).select_related('shift_type')}
        for staff_id, shift_id in ShiftAssignment.objects.filter(
                shift__in=nearby, staff__is_active=True).values_list('staff_id', 'shift_id'):
            shift = nearby[shift_id]
            self.base_shifts[staff_id].append(shift)
            self.base_hours[staff_id, _week_start(shift.start_datetime.date())] += _duration(shift)

    def _load_preferences_and_rules(self):
        preferences = list(Preference.objects.filter(
            Q(end_date__isnull=True) | Q(end_date__gte=self.start_date), start_date__lte=self.end_date))
        self.hard_preferences = _group(
            [p for p in preferences if p.is_hard_constraint], lambda p: p.staff_id)
        soft = [p for p in preferences if not p.is_hard_constraint]
        rules = Rule.objects.filter(
            Q(valid_to__isnull=True) | Q(valid_to__gte=self.start_date), valid_from__lte=self.end_date)
        self.preloaded = {
            'staff': self.all_staff,
            'prefs_by_staff': _group(soft, lambda p: p.staff_id),
            'rules': {r.rule_type: float(r.value) for r in rules},
        }

    # ─── Contraintes dures ─────────────────────────────────────

    def _rule(self, name, day):
        if (name, day) not in self._rule_cache:
            self._rule_cache[name, day] = get_rule_value(name, day)
        return self._rule_cache[name, day]

    def compatible(self, a, b):
        """Deux gardes peuvent-elles être tenues par la même personne (ni chevauchement, ni repos trop court) ?"""
        key = (a.id, b.id) if a.id < b.id else (b.id, a.id)
        if key not in self._compatible_cache:
            first, second = sorted((a, b), key=lambda s: s.start_datetime)
            gap = (second.start_datetime - first.end_datetime).total_seconds() / 3600
            self._compatible_cache[key] = a.id != b.id and gap >= required_rest_hours(
                first.shift_type, second.start_datetime.date(), self._rule
            )
        return self._compatible_cache[key]

    def _is_eligible(self, staff, shift):
        """Contraintes qui ne dépendent pas des autres affectations proposées."""
        day = shift.start_datetime.date()
        contract = _active_contract(staff)
        return not (
            any(a.start_date <= day <= (a.actual_end_date or a.expected_end_date)
                for a in self.absences_by_staff.get(staff.id, ()))
            or (shift.shift_type.night_shift and contract and not contract.contract_type.night_shift_allowed)
            or any(p.start_date <= day and (not p.end_date or p.end_date >= day)
                   and hard_preference_violation(p, shift)
                   for p in self.hard_preferences.get(staff.id, ()))
            or not self._is_certified(staff, shift, day)
        )

    def _is_certified(self, staff, shift, day):
        required = self.required_certifications.get(shift.id)
        if not required:
            return True
        to_check = [c.certification_id for c in self.certifications_by_staff.get(staff.id, ()) if c.is_valid_on(day)]
        owned = set()
        while to_check:   # une certification vaut aussi pour ses prérequis
            certification = to_check.pop()
            if certification not in owned:
                owned.add(certification)
                to_check += self.implied_certifications.get(certification, ())
        return required <= owned

    # ─── Algorithme génétique ──────────────────────────────────

    def create_individual(self):
        return self._repair([None] * len(self.target_shifts))

    def _repair(self, individual):
        """
        Rend un planning réalisable : retire les affectations qui violent une contrainte
        dure, puis tente de pourvoir les places vides. Une place impossible reste à None.
        """
        roster = _Roster(self)
        repaired = [None] * len(individual)

        def place(i, staff_id):
            if not roster.can_add(staff_id, self.target_shifts[i]):
                return False
            repaired[i] = staff_id
            roster.add(staff_id, self.target_shifts[i])
            return True

        for i in self.fill_order:
            if individual[i] is not None:
                place(i, individual[i])
        for i in self.fill_order:
            if repaired[i] is None:
                candidates = self.eligible_map[self.target_shifts[i].id]
                any(place(i, staff_id) for staff_id in random.sample(candidates, len(candidates)))
        return repaired

    def _crossover(self, a, b):
        if len(a) < 2:
            return a[:], b[:]
        cut = random.randint(1, len(a) - 1)
        return a[:cut] + b[cut:], b[:cut] + a[cut:]

    def _mutate(self, individual):
        i = random.randrange(len(individual))
        if candidates := self.eligible_map[self.target_shifts[i].id]:
            individual[i] = random.choice(candidates)

    def get_fitness(self, individual):
        """Score à minimiser."""
        filled = [
            {'staff_id': staff_id, 'shift': shift}
            for staff_id, shift in zip(individual, self.target_shifts, strict=True) if staff_id is not None
        ]
        unfilled = len(individual) - len(filled)
        return evaluate_fitness(filled, self.start_date, self.end_date, self.preloaded) + unfilled * UNFILLED_PENALTY

    def _ranked(self, population):
        """[(score, individu)], du meilleur au moins bon."""
        return sorted(((self.get_fitness(ind), ind) for ind in population), key=lambda pair: pair[0])

    def run(self):
        """Retourne (affectations proposées, score)."""
        if not self.target_shifts:
            return [], 0
        ranked = self._ranked([self.create_individual() for _ in range(self.pop_size)])
        for _ in range(self.generations):
            population = [individual for _, individual in ranked[:2]]   # les deux meilleurs sont conservés
            while len(population) < self.pop_size:
                parents = (random.choice(ranked[:PARENTS])[1] for _ in range(2))
                for child in self._crossover(*parents):
                    if random.random() < MUTATION_RATE:
                        self._mutate(child)
                    population.append(self._repair(child))
            ranked = self._ranked(population[:self.pop_size])

        score, best = ranked[0]
        return [
            {
                'staff_id': staff_id,
                'staff_name': str(self.staff_by_id[staff_id]),
                'shift_id': shift.id,
                'shift_info': str(shift),
            }
            for staff_id, shift in zip(best, self.target_shifts, strict=True) if staff_id is not None
        ], score


def save_planning(items, service_ids=None):
    """
    Enregistre les affectations valides et retourne (nombre créé, liste des refus).
    Chacune est enregistrée séparément : un refus n'annule pas les autres.
    `service_ids` refuse les gardes des autres services ; None = tout l'hôpital.
    """
    rejected = []

    def reject(item, reasons):
        info = item if isinstance(item, dict) else {}
        fields = ('staff_id', 'staff_name', 'shift_id', 'shift_info')
        rejected.append({**{f: info.get(f) for f in fields}, 'reasons': reasons})

    for item in items:
        try:
            staff_id, shift_id = item['staff_id'], item['shift_id']
            if service_ids is not None and not Shift.objects.filter(
                    pk=shift_id, care_unit__service__in=service_ids).exists():
                reject(item, ['Cette garde appartient à un service que vous ne dirigez pas.'])
                continue
            assign(staff_id, shift_id)
        except (KeyError, TypeError, ValueError):
            reject(item, ['Affectation mal formée : staff_id et shift_id sont requis.'])
        except (Staff.DoesNotExist, Shift.DoesNotExist):
            reject(item, ['Soignant ou garde introuvable.'])
        except ValidationError as exc:
            reject(item, exc.messages)
    return len(items) - len(rejected), rejected
