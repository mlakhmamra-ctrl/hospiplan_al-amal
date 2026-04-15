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

3.  **Initialisation de la base de données** (à faire une seule fois) :
    Les migrations s'exécutent automatiquement. Pour peupler la base avec des données de test et créer un administrateur :
    ```bash
    docker exec -it hospiplan_api python manage.py seed_data
    docker exec -it hospiplan_api python manage.py createsuperuser
    ```

4.  **Accès aux services** :
    - **Interface Web (Frontend)** : [http://localhost:5173](http://localhost:5173)
    - **API (Backend)** : [http://localhost:8000/api/](http://localhost:8000/api/)
    - **Admin Django** : [http://localhost:8000/admin/](http://localhost:8000/admin/)

---

## 💻 Développement Local (Manuel)

Si vous ne souhaitez pas utiliser Docker :

### 1. Configuration du Backend
```bash
cd backend
python -m venv venv
source venv/bin/activate  # Ou venv\Scripts\activate sur Windows
pip install -r requirements.txt
python manage.py migrate
python manage.py runserver
```

### 2. Configuration du Frontend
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

## 👨‍💻 Livrables Phase 2
- [x] Versionnement propre via Git.
- [x] Dockerisation (Compose + Dockerfiles).
- [x] Documentation d'installation complète.
- [ ] Déploiement Cloud (En cours).
