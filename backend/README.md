# HospiPlan : serveur (Django)

## Prérequis
- Python 3.11 ou plus récent
- PostgreSQL 14 ou plus récent, avec une base `hospiplan` où `SQL HOSPIPLAN.sql` (racine du dépôt) est déjà chargé

## Installation sans Docker

```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows : venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env            # puis remplir DB_PASSWORD
python manage.py migrate
python manage.py createsuperuser
python manage.py runserver
```

`DEBUG=True` est réservé au développement. Sans cette ligne, le serveur exige une `SECRET_KEY` d'au moins 50 caractères et le HTTPS.

## Contrôles

```bash
ruff check .
python manage.py test
```

Les tests créent puis suppriment leur propre base : vos données ne sont pas touchées.

## Organisation de `api/`

| Fichier | Rôle |
|---|---|
| `models.py` | Tables existantes de `SQL HOSPIPLAN.sql` (non gérées par Django), comptes et formations |
| `serializers.py` | Lecture et validation des données |
| `permissions.py` | Droits par rôle et services dirigés par un cadre |
| `constraints.py` | Les 9 règles impératives et l'enregistrement d'une affectation |
| `engine_ga.py`, `soft_constraints.py` | Auto-planning et score de qualité |
| `*_views.py` | Routes, une famille par fichier |

## Endpoints API

| Méthode | URL | Description |
|---------|-----|-------------|
| GET/POST | `/api/staff/` | Liste / créer soignants |
| GET/PUT/PATCH/DELETE | `/api/staff/<id>/` | Détail soignant |
| GET/POST | `/api/shifts/` | Liste / créer gardes |
| GET/PUT/DELETE | `/api/shifts/<id>/` | Détail garde |
| **GET/POST** | **`/api/assignments/`** | **Affectation (contraintes dures vérifiées)** |
| DELETE | `/api/assignments/<id>/` | Supprimer affectation |
| GET/POST | `/api/absences/` | Absences |
| GET | `/api/services/` | Référentiel services |
| GET | `/api/care-units/` | Référentiel unités |
| GET | `/api/shift-types/` | Types de gardes |
| GET | `/api/certifications/` | Certifications |
| GET | `/api/roles/` | Rôles |
| GET | `/api/rules/` | Règles légales |
| GET | `/api/dashboard/` | KPIs tableau de bord |
| GET/POST | `/api/staff-certifications/` | Certifications des soignants |
| PATCH/DELETE | `/api/staff-certifications/<id>/` | Renouveler / retirer |
| GET, POST | `/api/auth/me/`, `/api/auth/login/`, `/api/auth/logout/`, `/api/auth/password/` | Session et mot de passe |
| GET/POST/PATCH | `/api/accounts/` | Comptes (administrateur) |
| GET/POST/PATCH/DELETE | `/api/trainings/` | Catalogue de formations |
| GET/POST/PATCH | `/api/training-sessions/` | Sessions ; `<id>/cancel/` et `<id>/complete/` en POST |
| GET/POST/DELETE | `/api/enrollments/` | Inscriptions ; `<id>/confirm/`, `<id>/refuse/` en POST, `<id>/attestation/` en GET |
| GET | `/api/health/` | État du service (public) |

Toutes les routes sauf `auth` et `health` exigent une connexion. Les droits par rôle sont définis dans `api/permissions.py`.

## Contraintes dures vérifiées à chaque POST /api/assignments/

1. **CD-01** Soignant actif
2. **CD-02** Pas d'absence déclarée couvrant ce créneau
3. **CD-03** Pas de chevauchement horaire avec une autre garde
4. **CD-04** Toutes les certifications requises (non expirées)
5. **CD-05** Repos minimum respecté avant et après la garde
6. **CD-06** Quota d'heures hebdomadaires non dépassé
7. **CD-07** Garde de nuit autorisée par le contrat
8. **CD-08** Contraintes impératives déclarées (Preference.is_hard_constraint=True)
9. **CD-09** Nombre maximum de soignants sur ce poste non atteint

En cas de violation → **HTTP 409 Conflict** avec :
```json
{
  "error": "Contrainte(s) dure(s) violée(s)",
  "violations": ["message violation 1", "message violation 2"]
}
```
