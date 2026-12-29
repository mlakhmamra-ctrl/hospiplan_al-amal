from datetime import UTC, datetime

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models


class WallClockField(models.DateTimeField):
    """
    Heure affichée à l'horloge de l'hôpital, dans une colonne SQL sans fuseau.
    7 h reste 7 h, même quand le décalage du Maroc change : aucune conversion.
    """

    def get_prep_value(self, value):
        value = self.to_python(value) if not hasattr(value, 'resolve_expression') else value
        if isinstance(value, datetime) and value.tzinfo is None:
            value = value.replace(tzinfo=UTC)
        return super().get_prep_value(value)

    def deconstruct(self):
        name, _, args, kwargs = super().deconstruct()
        return name, 'django.db.models.DateTimeField', args, kwargs   # rien à migrer


class Staff(models.Model):
    first_name = models.CharField(max_length=100)
    last_name  = models.CharField(max_length=100)
    email      = models.EmailField(unique=True)
    phone      = models.CharField(max_length=20, blank=True, null=True)
    is_active  = models.BooleanField(default=True)
    hire_date  = models.DateField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = False
        db_table = 'staff'
        ordering = ['last_name', 'first_name']

    def __str__(self):
        return f"{self.first_name} {self.last_name}"


class Role(models.Model):
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        managed = False
        db_table = 'role'

    def __str__(self):
        return self.name


class StaffRole(models.Model):
    staff = models.ForeignKey(Staff, on_delete=models.CASCADE,
                              db_column='staff_id', primary_key=True)
    role  = models.ForeignKey(Role,  on_delete=models.CASCADE,
                              db_column='role_id')

    class Meta:
        managed = False
        db_table = 'staff_role'
        unique_together = [('staff', 'role')]


class Specialty(models.Model):
    name   = models.CharField(max_length=100, unique=True)
    parent = models.ForeignKey('self', null=True, blank=True,
                               on_delete=models.SET_NULL, related_name='children')

    class Meta:
        managed = False
        db_table = 'specialty'

    def __str__(self):
        return self.name


class StaffSpecialty(models.Model):
    staff     = models.ForeignKey(Staff,     on_delete=models.CASCADE,
                                  db_column='staff_id', primary_key=True)
    specialty = models.ForeignKey(Specialty, on_delete=models.CASCADE,
                                  db_column='specialty_id')

    class Meta:
        managed = False
        db_table = 'staff_specialty'
        unique_together = [('staff', 'specialty')]


class ContractType(models.Model):
    name                = models.CharField(max_length=50, unique=True)
    max_hours_per_week  = models.IntegerField()
    leave_days_per_year = models.IntegerField(default=25)
    night_shift_allowed = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = 'contract_type'

    def __str__(self):
        return self.name


class Contract(models.Model):
    staff            = models.ForeignKey(Staff,        on_delete=models.CASCADE,
                                         related_name='contracts')
    contract_type    = models.ForeignKey(ContractType, on_delete=models.CASCADE)
    start_date       = models.DateField()
    end_date         = models.DateField(null=True, blank=True)
    workload_percent = models.IntegerField(default=100)

    class Meta:
        managed = False
        db_table = 'contract'

    def __str__(self):
        return f"{self.staff} — {self.contract_type}"


class Certification(models.Model):
    name = models.CharField(max_length=150, unique=True)

    class Meta:
        managed = False
        db_table = 'certification'

    def __str__(self):
        return self.name


class CertificationDependency(models.Model):
    parent_cert   = models.ForeignKey(Certification, on_delete=models.CASCADE,
                                      related_name='requires', primary_key=True,
                                      db_column='parent_cert_id')
    required_cert = models.ForeignKey(Certification, on_delete=models.CASCADE,
                                      related_name='required_by',
                                      db_column='required_cert_id')

    class Meta:
        managed = False
        db_table = 'certification_dependency'
        unique_together = [('parent_cert', 'required_cert')]


class StaffCertification(models.Model):
    staff           = models.ForeignKey(Staff,         on_delete=models.CASCADE,
                                        related_name='certifications')
    certification   = models.ForeignKey(Certification, on_delete=models.CASCADE)
    obtained_date   = models.DateField()
    expiration_date = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'staff_certification'

    def is_valid_on(self, date):
        return self.obtained_date <= date and (not self.expiration_date or self.expiration_date > date)


class Service(models.Model):
    name              = models.CharField(max_length=100, unique=True)
    manager           = models.ForeignKey(Staff, null=True, blank=True,
                                          on_delete=models.SET_NULL,
                                          related_name='managed_services')
    bed_capacity      = models.IntegerField()
    criticality_level = models.IntegerField(default=1)

    class Meta:
        managed = False
        db_table = 'service'

    def __str__(self):
        return self.name


class CareUnit(models.Model):
    service = models.ForeignKey(Service, on_delete=models.CASCADE,
                                related_name='care_units')
    name    = models.CharField(max_length=100)

    class Meta:
        managed = False
        db_table = 'care_unit'

    def __str__(self):
        return f"{self.service.name} › {self.name}"


class ServiceStatus(models.Model):
    STATUS_CHOICES = [
        ('ouvert', 'Ouvert'),
        ('ferme', 'Fermé'),
        ('sous_effectif', 'Sous-effectif'),
    ]
    service    = models.ForeignKey(Service, on_delete=models.CASCADE,
                                   related_name='statuses')
    status     = models.CharField(max_length=20, choices=STATUS_CHOICES)
    start_date = models.DateField()
    end_date   = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'service_status'


class StaffServiceAssignment(models.Model):
    staff      = models.ForeignKey(Staff,   on_delete=models.CASCADE,
                                   related_name='service_assignments')
    service    = models.ForeignKey(Service, on_delete=models.CASCADE)
    start_date = models.DateField()
    end_date   = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'staff_service_assignment'


class ShiftType(models.Model):
    name                = models.CharField(max_length=50, unique=True)
    duration_hours      = models.IntegerField()
    extra_pay_percent   = models.IntegerField(default=0)
    night_shift         = models.BooleanField(default=False)
    weekend_shift       = models.BooleanField(default=False)
    on_call             = models.BooleanField(default=False)
    rest_hours_required = models.IntegerField(default=11)

    class Meta:
        managed = False
        db_table = 'shift_type'

    def __str__(self):
        return self.name


class Shift(models.Model):
    care_unit      = models.ForeignKey(CareUnit,  on_delete=models.CASCADE,
                                       related_name='shifts')
    shift_type     = models.ForeignKey(ShiftType, on_delete=models.CASCADE)
    start_datetime = WallClockField()
    end_datetime   = WallClockField()
    min_staff      = models.IntegerField(default=1)
    max_staff      = models.IntegerField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'shift'
        ordering = ['start_datetime']

    def __str__(self):
        return f"{self.care_unit} — {self.start_datetime:%d/%m %H:%M}"


class ShiftRequiredCertification(models.Model):
    shift         = models.ForeignKey(Shift,         on_delete=models.CASCADE,
                                      related_name='required_certifications',
                                      primary_key=True, db_column='shift_id')
    certification = models.ForeignKey(Certification, on_delete=models.CASCADE,
                                      db_column='certification_id')

    class Meta:
        managed = False
        db_table = 'shift_required_certification'
        unique_together = [('shift', 'certification')]


class ShiftAssignment(models.Model):
    shift       = models.ForeignKey(Shift, on_delete=models.CASCADE,
                                    related_name='assignments')
    staff       = models.ForeignKey(Staff, on_delete=models.CASCADE,
                                    related_name='assignments')
    assigned_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        managed = False
        db_table = 'shift_assignment'
        unique_together = [('shift', 'staff')]

    def __str__(self):
        return f"{self.staff} → {self.shift}"


class AbsenceType(models.Model):
    name          = models.CharField(max_length=80, unique=True)
    impacts_quota = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = 'absence_type'

    def __str__(self):
        return self.name


class Absence(models.Model):
    staff             = models.ForeignKey(Staff,       on_delete=models.CASCADE,
                                          related_name='absences')
    absence_type      = models.ForeignKey(AbsenceType, on_delete=models.CASCADE)
    start_date        = models.DateField()
    expected_end_date = models.DateField()
    actual_end_date   = models.DateField(null=True, blank=True)
    is_planned        = models.BooleanField(default=True)

    class Meta:
        managed = False
        db_table = 'absence'
        ordering = ['-start_date']

    def __str__(self):
        return f"{self.staff} — {self.absence_type}"


class Preference(models.Model):
    staff              = models.ForeignKey(Staff, on_delete=models.CASCADE,
                                           related_name='preferences')
    type               = models.CharField(max_length=50, blank=True, null=True)
    description        = models.TextField(blank=True, null=True)
    is_hard_constraint = models.BooleanField(default=False)
    start_date         = models.DateField()
    end_date           = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'preference'


class PatientLoad(models.Model):
    care_unit      = models.ForeignKey(CareUnit, on_delete=models.CASCADE)
    date           = models.DateField()
    patient_count  = models.IntegerField()
    occupancy_rate = models.DecimalField(max_digits=5, decimal_places=2,
                                         null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'patient_load'
        unique_together = [('care_unit', 'date')]


class StaffLoan(models.Model):
    staff        = models.ForeignKey(Staff,   on_delete=models.CASCADE,
                                     related_name='loans')
    from_service = models.ForeignKey(Service, on_delete=models.CASCADE,
                                     related_name='loans_from')
    to_service   = models.ForeignKey(Service, on_delete=models.CASCADE,
                                     related_name='loans_to')
    start_date   = models.DateField()
    end_date     = models.DateField()
    reason       = models.TextField(blank=True, null=True)

    class Meta:
        managed = False
        db_table = 'staff_loan'


class Rule(models.Model):
    name        = models.CharField(max_length=100)
    description = models.TextField(blank=True, null=True)
    rule_type   = models.CharField(max_length=50)
    value       = models.DecimalField(max_digits=10, decimal_places=2)
    unit        = models.CharField(max_length=20, blank=True, null=True)
    valid_from  = models.DateField()
    valid_to    = models.DateField(null=True, blank=True)

    class Meta:
        managed = False
        db_table = 'rule'

    def __str__(self):
        return f"{self.name} ({self.rule_type}={self.value})"


class Account(models.Model):
    """Rôle applicatif d'un utilisateur (table gérée par les migrations Django)."""
    ADMIN = 'admin'
    CADRE = 'cadre'
    SOIGNANT = 'soignant'
    ROLE_CHOICES = [
        (ADMIN, 'Administrateur'),
        (CADRE, 'Cadre de santé'),
        (SOIGNANT, 'Soignant'),
    ]
    user  = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE,
                                 related_name='account')
    role  = models.CharField(max_length=20, choices=ROLE_CHOICES)
    # Pas de contrainte SQL : la table staff peut être créée après les migrations
    staff = models.OneToOneField(Staff, null=True, blank=True, on_delete=models.SET_NULL,
                                 related_name='account', db_constraint=False)

    class Meta:
        db_table = 'account'

    def __str__(self):
        return f"{self.user} ({self.get_role_display()})"


# ─── Formations (tables gérées par les migrations Django) ───────
# db_constraint=False vers les tables du fichier SQL : elles peuvent être créées après.

class Training(models.Model):
    title           = models.CharField(max_length=150, unique=True)
    description     = models.TextField(blank=True)
    certification   = models.ForeignKey(Certification, null=True, blank=True,
                                        on_delete=models.SET_NULL, db_constraint=False,
                                        related_name='trainings')
    # Durée de validité de la certification délivrée (vide = permanente)
    validity_months = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(600)])

    class Meta:
        db_table = 'training'

    def __str__(self):
        return self.title


class TrainingSession(models.Model):
    PLANNED = 'planned'
    COMPLETED = 'completed'
    CANCELLED = 'cancelled'
    STATUS_CHOICES = [(PLANNED, 'Planifiée'), (COMPLETED, 'Terminée'), (CANCELLED, 'Annulée')]

    training   = models.ForeignKey(Training, on_delete=models.PROTECT, related_name='sessions')
    start_date = models.DateField()
    end_date   = models.DateField()
    location   = models.CharField(max_length=150, blank=True)
    trainer    = models.CharField(max_length=150, blank=True)
    capacity   = models.PositiveSmallIntegerField(validators=[MinValueValidator(1)])
    status     = models.CharField(max_length=20, choices=STATUS_CHOICES, default=PLANNED)

    class Meta:
        db_table = 'training_session'

    def __str__(self):
        return f"{self.training} ({self.start_date:%d/%m/%Y})"


class Enrollment(models.Model):
    REQUESTED = 'requested'
    CONFIRMED = 'confirmed'
    REFUSED = 'refused'
    ATTENDED = 'attended'
    MISSED = 'missed'
    STATUS_CHOICES = [
        (REQUESTED, 'Demandée'), (CONFIRMED, 'Confirmée'), (REFUSED, 'Refusée'),
        (ATTENDED, 'Présent'), (MISSED, 'Absent'),
    ]

    session = models.ForeignKey(TrainingSession, on_delete=models.CASCADE, related_name='enrollments')
    staff   = models.ForeignKey(Staff, on_delete=models.CASCADE, db_constraint=False,
                                related_name='enrollments')
    status  = models.CharField(max_length=20, choices=STATUS_CHOICES)
    # Absence « Formation » qui rend le soignant indisponible pour le planning
    absence = models.OneToOneField(Absence, null=True, blank=True, on_delete=models.SET_NULL,
                                   db_constraint=False, related_name='enrollment')
    attestation_number = models.CharField(max_length=30, unique=True, null=True, blank=True)
    attested_on        = models.DateField(null=True, blank=True)

    class Meta:
        db_table = 'training_enrollment'
        constraints = [
            models.UniqueConstraint(fields=['session', 'staff'], name='unique_enrollment'),
        ]

    def __str__(self):
        return f"{self.staff} → {self.session}"
