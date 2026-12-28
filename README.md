# 🏥 HospiPlan — Système d'Information Hospitalier (Bootcamp Al Amal)

**HospiPlan** est une plateforme de gestion et d'optimisation du planning hospitalier. Ce projet automatise la répartition des gardes tout en respectant les contraintes réglementaires et l'équité de travail via une **métaheuristique (Algorithme Génétique)**.

---

## 🏗️ Architecture Technique

- **Frontend** : React (Vite) + Vanilla CSS.
- **Backend** : Django REST Framework (Python 3.11).
- **Base de données** : PostgreSQL 15.
- **Conteneurisation** : Docker & Docker-compose.

---

## 🚀 Installation Rapide (Docker)

Le moyen le plus simple de lancer le projet complet est d'utiliser **Docker Compose** :

1.  **Préparation des variables d'environnement** :
    ```bash
    cp backend/.env.example backend/.env
    ```

2.  **Lancement des conteneurs** :
    ```bash
    docker-compose up --build
    ```

3.  **Données de démonstration** :
    Au premier lancement, PostgreSQL charge `SQL HOSPIPLAN.sql` (tables et données), puis les migrations Django s'exécutent. Pour ajouter une semaine de gardes à pourvoir par l'auto-planning et créer un administrateur :
    ```bash
    docker exec -it hospiplan_api python manage.py seed_data
    docker exec -it hospiplan_api python manage.py createsuperuser
    ```
    > Le fichier SQL n'est chargé que si le volume PostgreSQL est neuf. Il **supprime et recrée** toutes les tables métier : ne le rejouez pas sur une base contenant des données à conserver.

4.  **Connexion et profils** :
    Connectez-vous avec le compte créé par `createsuperuser`, puis créez les autres dans la page **Comptes**.

    | Profil | Droits |
    |---|---|
    | Administrateur | Tout, y compris les comptes et les fiches soignants |
    | Cadre de santé | Gardes, affectations, absences, certifications, formations et auto-planning |
    | Soignant | Consultation du planning, de ses absences et de ses certifications ; demandes d'inscription et attestations de formation |

    **Formations** : une inscription confirmée crée une absence « Formation » qui bloque le planning. À la clôture d'une session, les présents reçoivent une attestation et leur certification est attribuée ou renouvelée.

5.  **Accès aux services** :
    - **Interface Web (Frontend)** : [http://localhost:5173](http://localhost:5173)
    - **API (Backend)** : [http://localhost:8002/api/](http://localhost:8002/api/)
    - **Admin Django** : [http://localhost:8002/admin/](http://localhost:8002/admin/)

---

## 💻 Développement Local (Manuel)

Si vous ne souhaitez pas utiliser Docker :

### 1. Création de la base (PostgreSQL)
Sur une base neuve uniquement, car le script supprime les tables métier existantes :
```bash
createdb -U postgres hospiplan
psql -U postgres -d hospiplan -f "SQL HOSPIPLAN.sql"
```

### 2. Configuration du Backend
```bash
cd backend
cp .env.example .env   # puis adapter DB_HOST=localhost et DB_PASSWORD
python -m venv venv
source venv/bin/activate  # Ou venv\Scripts\activate sur Windows
pip install -r requirements.txt
python manage.py migrate
python manage.py seed_data
python manage.py createsuperuser
python manage.py runserver
```

### 3. Configuration du Frontend
```bash
cd frontend
npm install
npm run dev
```

---

## 🌍 Déploiement (Phase 2 - Optionnel)

Le déploiement recommandé pour ce projet est :

- **Frontend** : [Vercel](https://vercel.com/) (Connecté au dépôt GitHub).
- **Backend** : [Render.com](https://render.com/) ou [Railway.app](https://railway.app/).
- **Base de données** : PostgreSQL hébergé sur [Supabase](https://supabase.com/) ou Render.

**Configuration Vercel** : 
1. Importez le dossier `frontend` comme projet Vercel.
2. Ajoutez la variable d'environnement `VITE_API_URL` pointant vers l'URL de votre API déployée.

> La connexion utilise un cookie de session : le frontend et l'API doivent être servis sur le **même domaine**, comme avec `render.yaml` ou Docker Compose. Un frontend Vercel appelant une API sur un autre domaine ne pourra pas se connecter.

---

## 🧬 L'Algorithme de Planning

Le moteur `engine_ga.py` implémente un **Algorithme Génétique** qui :
- Génère des populations de plannings.
- Calcule un **Fitness Score** basé sur 9 contraintes (Repose minimum, certifications, équité).
- Effectue des mutations pour sortir des optimums locaux.
- Optimise les performances avec un cache en mémoire vive.

---

## 📁 Structure du Projet

```text
├── backend/          # Django API & Moteur GA
├── frontend/         # Interface React
├── docker-compose.yml # Orchestration Docker
└── README.md         # Documentation principale
```

---

## 👨‍💻 Livrables 
- [x] Versionnement propre via Git.
- [x] Dockerisation (Compose + Dockerfiles).
- [x] Documentation d'installation complète.
- [ ] Déploiement Cloud (En cours).
