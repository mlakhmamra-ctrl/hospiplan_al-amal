import random
from django.core.management.base import BaseCommand
from api.models import Staff, Service, Contract, Certification, StaffCertification

class Command(BaseCommand):
    help = 'Peupler la base de données avec des données de test cohérentes (Phase 2)'

    def handle(self, *args, **kwargs):
        self.stdout.write("Initialisation des données de test...")

        # 1. Services hospitaliers
        services_names = ['Urgences', 'Cardiologie', 'Pédiatrie', 'Réanimation', 'Chirurgie']
        services = []
        for name in services_names:
            service, _ = Service.objects.get_or_create(name=name, code=name[:3].upper())
            services.append(service)
        self.stdout.write(f"- {len(services)} services créés.")

        # 2. Certifications
        cert_names = ['ACLS (Soins intensifs)', 'PALS (Pédiatrie)', 'Réanimation de base', 'Gestion de crise']
        certs = []
        for name in cert_names:
            cert, _ = Certification.objects.get_or_create(name=name, code=name[:4].upper().strip())
            certs.append(cert)

        # 3. Contrats standards
        contract_35h, _ = Contract.objects.get_or_create(
            name='Temps Plein (35h)',
            weekly_hours=35,
            max_consecutive_days=5,
            min_rest_hours=11
        )
        contract_24h, _ = Contract.objects.get_or_create(
            name='Temps Partiel (24h)',
            weekly_hours=24,
            max_consecutive_days=3,
            min_rest_hours=12
        )

        # 4. Personnel soignant (Données fictives réalistes)
        staff_data = [
            ('Dr. Ahmed Al-Amal', 'MEDECIN', 'Cardiologie'),
            ('Dr. Sarah Benani', 'MEDECIN', 'Urgences'),
            ('Mme. Fatima Zahra', 'INFIRMIER', 'Réanimation'),
            ('M. Omar Mansouri', 'INFIRMIER', 'Pédiatrie'),
            ('Dr. Karim Kadiri', 'MEDECIN', 'Réanimation'),
            ('Mme. Salma Idrissi', 'INFIRMIER', 'Urgences'),
            ('M. Youssef Tahiri', 'AIDE_SOIGNANT', 'Chirurgie'),
            ('Mme. Meriem Laroui', 'INFIRMIER', 'Cardiologie'),
            ('Dr. Laila Chraibi', 'MEDECIN', 'Pédiatrie'),
            ('M. Mehdi Saidi', 'INFIRMIER', 'Urgences'),
        ]

        for name, role, service_name in staff_data:
            service = Service.objects.get(name=service_name)
            staff, created = Staff.objects.get_or_create(
                first_name=name.split(' ')[0],
                last_name=' '.join(name.split(' ')[1:]),
                role=role,
                service=service,
                defaults={'contract': contract_35h if role != 'AIDE_SOIGNANT' else contract_24h}
            )
            
            # Ajouter une certification aléatoire
            if created:
                StaffCertification.objects.create(
                    staff=staff,
                    certification=random.choice(certs),
                    acquired_date='2023-01-01'
                )

        self.stdout.write(self.style.SUCCESS('Base de données peuplée avec succès !'))
