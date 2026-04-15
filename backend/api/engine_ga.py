"""
engine_ga.py — HospiPlan Phase 3 (Version Ultra-Optimisée)
Moteur d'optimisation par ALGORITHME GÉNÉTIQUE.
"""
import random
from datetime import date, timedelta
from django.db import transaction
from django.db.models import Q
from django.core.exceptions import ValidationError

from .models import Staff, Shift, ShiftAssignment, Absence, StaffCertification, ShiftRequiredCertification, CertificationDependency, Rule, Preference
from .soft_constraints import evaluate_fitness


class HospiGA:
    def __init__(self, start_date, end_date, population_size=30, generations=20):
        self.start_date = start_date
        self.end_date   = end_date
        self.pop_size   = population_size
        self.generations = generations
        
        # 1. RÉCUPÉRATION MASSIVE DES DONNÉES (ZÉRO DB DANS LA BOUCLE)
        self.all_staff = list(Staff.objects.filter(is_active=True).prefetch_related(
            'contracts', 'contracts__contract_type'
        ))
        self.staff_by_id = {s.id: s for s in self.all_staff}
        
        # Charger les absences
        absences = Absence.objects.filter(
            start_date__lte=end_date,
        ).filter(Q(actual_end_date__gte=start_date) | Q(actual_end_date__isnull=True, expected_end_date__gte=start_date))
        self.absences_by_staff = {}
        for ab in absences:
            if ab.staff_id not in self.absences_by_staff: self.absences_by_staff[ab.staff_id] = []
            self.absences_by_staff[ab.staff_id].append(ab)

        # Charger les certifications des soignants
        staff_certs = StaffCertification.objects.filter(staff__is_active=True)
        self.staff_certs_by_id = {}
        for sc in staff_certs:
            if sc.staff_id not in self.staff_certs_by_id: self.staff_certs_by_id[sc.staff_id] = []
            self.staff_certs_by_id[sc.staff_id].append(sc)

        # Charger la hiérarchie des certifications
        deps = CertificationDependency.objects.all()
        self.cert_deps = {} # parent -> list of required
        for d in deps:
            if d.parent_cert_id not in self.cert_deps: self.cert_deps[d.parent_cert_id] = []
            self.cert_deps[d.parent_cert_id].append(d.required_cert_id)

        # Charger les gardes et leurs besoins
        self.shifts = list(Shift.objects.filter(
            start_datetime__date__range=(start_date, end_date)
        ).select_related('shift_type', 'care_unit__service').prefetch_related('assignments'))
        
        # Charger les certifs requises par garde
        shift_reqs = ShiftRequiredCertification.objects.filter(shift__in=self.shifts)
        self.shift_reqs_by_id = {}
        for sr in shift_reqs:
            if sr.shift_id not in self.shift_reqs_by_id: self.shift_reqs_by_id[sr.shift_id] = []
            self.shift_reqs_by_id[sr.shift_id].append(sr.certification_id)

        # Filtrer les gardes qui ont encore besoin de monde
        self.target_shifts = []
        for s in self.shifts:
            needed = s.min_staff - s.assignments.count()
            for _ in range(max(0, needed)):
                self.target_shifts.append(s)

        # Charger les préférences et règles (pour fitness)
        soft_prefs = list(Preference.objects.filter(
            is_hard_constraint=False,
            start_date__lte=end_date,
        ).filter(Q(end_date__isnull=True) | Q(end_date__gte=start_date)))
        
        prefs_by_staff = {}
        for p in soft_prefs:
            if p.staff_id not in prefs_by_staff: prefs_by_staff[p.staff_id] = []
            prefs_by_staff[p.staff_id].append(p)
            
        rules = {r.rule_type: float(r.value) for r in Rule.objects.filter(
            valid_from__lte=end_date
        ).filter(Q(valid_to__isnull=True) | Q(valid_to__gte=start_date))}
        
        self.preloaded = {
            'staff': self.all_staff,
            'prefs': soft_prefs,
            'prefs_by_staff': prefs_by_staff,
            'rules': rules
        }

        # 2. PRÉ-CALCUL DE L'ÉLIGIBILITÉ (DURES STATIQUES)
        self.eligible_map = {}
        for s in self.target_shifts:
            eligible = []
            req_certs = self.shift_reqs_by_id.get(s.id, [])
            for staff in self.all_staff:
                if self._check_eligible_static(staff, s, req_certs):
                    eligible.append(staff.id)
            self.eligible_map[s.id] = eligible

    def _check_eligible_static(self, staff, shift, req_certs):
        # 1. Actif
        if not staff.is_active: return False
        
        # 2. Absences
        s_date = shift.start_datetime.date()
        for ab in self.absences_by_staff.get(staff.id, []):
            end = ab.actual_end_date or ab.expected_end_date
            if ab.start_date <= s_date <= end: return False
            
        # 3. Certifications (incluant hiérarchie locale)
        if req_certs:
            owned = self.staff_certs_by_id.get(staff.id, [])
            # Liste des IDs valides possédés
            owned_ids = set()
            for sc in owned:
                if sc.obtained_date <= s_date and (not sc.expiration_date or sc.expiration_date > s_date):
                    owned_ids.add(sc.certification_id)
            
            # Étendre avec hiérarchie
            all_owned = set(owned_ids)
            to_check = list(owned_ids)
            while to_check:
                curr = to_check.pop()
                for prereq in self.cert_deps.get(curr, []):
                    if prereq not in all_owned:
                        all_owned.add(prereq)
                        to_check.append(prereq)
            
            for req in req_certs:
                if req not in all_owned: return False

        # 4. Nuits autorisées
        if shift.shift_type.night_shift:
            contract = next((c for c in staff.contracts.all() if c.end_date is None), None)
            if contract and not contract.contract_type.night_shift_allowed: return False
            
        return True

    def create_individual(self):
        return [random.choice(self.eligible_map[s.id]) if self.eligible_map.get(s.id) else None 
                for s in self.target_shifts]

    def get_fitness(self, individual):
        assignments_data = []
        penalty = 0.0
        for i, sid in enumerate(individual):
            if sid is None:
                penalty += 1000
                continue
            assignments_data.append({'staff_id': sid, 'shift': self.target_shifts[i]})
        return evaluate_fitness(assignments_data, self.start_date, self.end_date, self.preloaded) + penalty

    def run(self):
        if not self.target_shifts: return [], 0
        population = [self.create_individual() for _ in range(self.pop_size)]
        
        for gen in range(self.generations):
            scored = sorted([(self.get_fitness(ind), ind) for ind in population], key=lambda x: x[0])
            new_population = [scored[0][1], scored[1][1]]
            while len(new_population) < self.pop_size:
                p1, p2 = random.choice(scored[:10])[1], random.choice(scored[:10])[1]
                if len(p1) > 1:
                    pt = random.randint(1, len(p1)-1)
                    c1, c2 = p1[:pt] + p2[pt:], p2[:pt] + p1[pt:]
                else:
                    c1, c2 = p1[:], p2[:]
                if random.random() < 0.2: self._mutate_ind(c1)
                if random.random() < 0.2: self._mutate_ind(c2)
                new_population.extend([c1, c2])
            population = new_population[:self.pop_size]
            
        best_score, best_ind = sorted([(self.get_fitness(ind), ind) for ind in population], key=lambda x: x[0])[0]
        results = []
        for i, sid in enumerate(best_ind):
            if sid:
                s = self.staff_by_id[sid]
                results.append({
                    'staff_id': sid,
                    'staff_name': f"{s.first_name} {s.last_name}",
                    'shift_id': self.target_shifts[i].id,
                    'shift_info': str(self.target_shifts[i])
                })
        return results, best_score

    def _mutate_ind(self, individual):
        idx = random.randint(0, len(individual)-1)
        candidates = self.eligible_map.get(self.target_shifts[idx].id, [])
        if candidates: individual[idx] = random.choice(candidates)


@transaction.atomic
def save_planning(assignments_list):
    created = 0
    for item in assignments_list:
        try:
            from .constraints import check_all_hard_constraints
            staff = Staff.objects.get(pk=item['staff_id'])
            shift = Shift.objects.get(pk=item['shift_id'])
            check_all_hard_constraints(staff, shift)
            ShiftAssignment.objects.create(staff=staff, shift=shift)
            created += 1
        except (ValidationError, Exception): continue
    return created
