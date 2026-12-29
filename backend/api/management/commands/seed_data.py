from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils import timezone

from api.models import (
    CareUnit,
    Certification,
    Contract,
    ContractType,
    Role,
    Service,
    Shift,
    ShiftType,
    Staff,
    StaffRole,
    StaffServiceAssignment,
    Training,
    TrainingSession,
)

SERVICE = 'Chirurgie'
UNIT = 'Chirurgie Générale'

# prénom, nom, rôle, temps de travail (%)
STAFF = [
    ('Ahmed', 'Al-Amal', 'Médecin', 100),
    ('Sarah', 'Benani', 'Médecin', 100),
    ('Fatima', 'Zahra', 'IDE', 100),
    ('Omar', 'Mansouri', 'IDE', 100),
    ('Karim', 'Kadiri', 'Médecin', 100),
    ('Salma', 'Idrissi', 'IDE', 100),
    ('Youssef', 'Tahiri', 'Aide-Soignant', 70),
    ('Meriem', 'Laroui', 'IDE', 100),
    ('Laila', 'Chraibi', 'Médecin', 100),
    ('Mehdi', 'Saidi', 'IDE', 100),
]


class Command(BaseCommand):
    help = "Ajoute un service de démonstration et une semaine de gardes à pourvoir par l'auto-planning"

    @transaction.atomic
    def handle(self, *args, **options):
        if Staff._meta.db_table not in connection.introspection.table_names():
            raise CommandError(
                "Les tables métier n'existent pas. Chargez d'abord « SQL HOSPIPLAN.sql » (voir README)."
            )

        today = timezone.localdate()
        hired = today - timedelta(days=365)

        service, _ = Service.objects.get_or_create(
            name=SERVICE, defaults={'bed_capacity': 20, 'criticality_level': 2})
        unit, _ = CareUnit.objects.get_or_create(service=service, name=UNIT)
        cdi, _ = ContractType.objects.get_or_create(name='CDI', defaults={'max_hours_per_week': 35})
        day, _ = ShiftType.objects.get_or_create(name='Matin 7h-15h', defaults={'duration_hours': 8})
        night, _ = ShiftType.objects.get_or_create(
            name='Garde de Nuit 23h-7h',
            defaults={'duration_hours': 8, 'night_shift': True, 'rest_hours_required': 12})

        new_staff = 0
        for first_name, last_name, role_name, workload in STAFF:
            staff, created = Staff.objects.get_or_create(
                email=f'{first_name}.{last_name}@demo.hospiplan.ma'.lower(),
                defaults={'first_name': first_name, 'last_name': last_name, 'hire_date': hired})
            if not created:
                continue
            new_staff += 1
            role, _ = Role.objects.get_or_create(name=role_name)
            StaffRole.objects.bulk_create([StaffRole(staff=staff, role=role)])
            Contract.objects.create(
                staff=staff, contract_type=cdi, start_date=hired, workload_percent=workload)
            StaffServiceAssignment.objects.create(staff=staff, service=service, start_date=hired)

        certification, _ = Certification.objects.get_or_create(name='Réanimation Cardio-Pulmonaire (RCP)')
        training, _ = Training.objects.get_or_create(
            title='Recyclage RCP',
            defaults={'description': 'Mise à jour des gestes de réanimation.',
                      'certification': certification, 'validity_months': 24})
        if not training.sessions.exists():
            start = today + timedelta(days=30)
            TrainingSession.objects.create(
                training=training, start_date=start, end_date=start + timedelta(days=1),
                location='Salle de formation', capacity=8)

        monday = today + timedelta(days=7 - today.weekday())
        new_shifts = 0
        for offset in range(7):
            for shift_type, hour in ((day, 7), (night, 23)):
                start = datetime.combine(monday + timedelta(days=offset), time(hour))
                _, created = Shift.objects.get_or_create(
                    care_unit=unit, shift_type=shift_type, start_datetime=start,
                    defaults={'end_datetime': start + timedelta(hours=8), 'min_staff': 2, 'max_staff': 3})
                new_shifts += created

        self.stdout.write(self.style.SUCCESS(
            f"{new_staff} soignant(s) et {new_shifts} garde(s) ajoutés au service {SERVICE}."))
        self.stdout.write(
            f"Auto-planning à essayer du {monday} au {monday + timedelta(days=6)}.")
