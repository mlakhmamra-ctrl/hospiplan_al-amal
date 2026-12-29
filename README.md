# 🏥 HospiPlan — Système d'Information Hospitalier (Bootcamp Al Amal)

**HospiPlan** est une plateforme de gestion et d'optimisation du planning hospitalier. Ce projet automatise la répartition des gardes tout en respectant les contraintes réglementaires et l'équité de travail via une **métaheuristique (Algorithme Génétique)**.

---

## 🏗️ Architecture Technique

- **Frontend** : React (Vite) + Vanilla CSS.
- **Backend** : Django REST Framework (Python 3.11).
- **Base de données** : PostgreSQL 15.
- **Conteneurisation** : Docker & Docker-compose.

---

## 🚀 Installation rapide (Docker)

1.  **Créer le fichier des mots de passe** : copiez `.env.example` sous le nom `.env`, à la racine du projet, puis remplissez `DB_PASSWORD` et `SECRET_KEY`. Sans eux, l'application refuse de démarrer. Pour obtenir une valeur aléatoire :
    ```bash
    docker run --rm python:3.11-slim python -c "import secrets; print(secrets.token_hex(32))"
    ```
    > Le fichier `.env` ne doit jamais être envoyé sur GitHub (il est déjà dans `.gitignore`).

2.  **Lancer l'application** :
    ```bash
    docker compose up --build -d
    ```
    Au premier lancement, PostgreSQL charge `SQL HOSPIPLAN.sql` : les tables et un hôpital de démonstration (190 soignants, 90 jours de gardes à partir du jour de l'installation).
    > Ce fichier n'est chargé que si le volume PostgreSQL est neuf. Il **supprime et recrée** toutes les tables métier : ne le rejouez pas sur une base contenant des données à conserver.

3.  **Créer un administrateur** :
    ```bash
    docker exec -it hospiplan_api python manage.py createsuperuser
    ```
    Pour ajouter un service de Chirurgie avec une semaine de gardes à pourvoir par l'auto-planning : `docker exec hospiplan_api python manage.py seed_data`.

4.  **Connexion et profils** :
    Connectez-vous avec le compte créé par `createsuperuser`, puis créez les autres dans la page **Comptes**.

    | Profil | Droits |
    |---|---|
    | Administrateur | Tout, y compris les comptes et les fiches soignants |
    | Cadre de santé | Gardes, affectations, absences, certifications, inscriptions et auto-planning **des services qu'il dirige** ; lecture du reste. Un cadre qui ne dirige aucun service gère tout l'hôpital |
    | Soignant | Consultation du planning, de ses absences et de ses certifications ; demandes d'inscription et attestations de formation |

    **Formations** : une inscription confirmée crée une absence « Formation » qui bloque le planning. À la clôture d'une session, les présents reçoivent une attestation et leur certification est attribuée ou renouvelée.

5.  **Accès aux services** :
    - **Interface Web (Frontend)** : [http://localhost:5173](http://localhost:5173)
    - **API (Backend)** : [http://localhost:8002/api/](http://localhost:8002/api/), depuis cet ordinateur seulement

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
cp .env.example .env   # puis remplir DB_PASSWORD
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

## ✅ Tests et qualité

```bash
# Serveur (PostgreSQL doit être lancé)
cd backend
pip install -r requirements-dev.txt
ruff check .
python manage.py test

# Interface
cd frontend
npm run lint
npm test
```

GitHub lance ces contrôles à chaque envoi (`.github/workflows/tests.yml`), avec une recherche des failles connues dans les bibliothèques.

**Mettre à jour les bibliothèques** : les versions sont fixées dans `backend/requirements.txt` et `frontend/package-lock.json`. Changez-les, relancez les tests, puis enregistrez les deux fichiers.

---

## 🌍 Mise en ligne

Démonstration en ligne : [hospiplan.vercel.app](https://hospiplan.vercel.app)

**Vercel et Neon (gratuits, usage non commercial)** : `vercel.json` met l'interface et l'API à la même adresse ; la base PostgreSQL est chez [Neon](https://neon.com/).

1. Créer une base Neon, y charger `SQL HOSPIPLAN.sql`, puis lancer `python manage.py migrate` et `python manage.py createcachetable` avec les variables ci-dessous.
2. Dans le projet Vercel, définir pour *Production* : `DATABASE_URL`, `SECRET_KEY`, `ALLOWED_HOSTS=.vercel.app`, `DEBUG=False`, `HTTPS=True` et `CACHE_TABLE=cache_connexion`.
3. Relier le dépôt GitHub au projet Vercel : chaque envoi sur `main` met le site à jour. Vercel ne lance pas les migrations : relancer `migrate` après un changement de la base.

**Render** : `render.yaml` décrit l'installation complète sur [Render](https://render.com/) : une base PostgreSQL et une image qui sert l'interface et l'API à la même adresse, en HTTPS. La clé secrète et le mot de passe de la base y sont créés automatiquement.

Sur votre propre serveur, utilisez Docker Compose derrière un serveur HTTPS, avec dans `.env` : `HTTPS=True` et `ALLOWED_HOSTS=votre-domaine`.

> La connexion utilise un cookie de session : l'interface et l'API doivent être servies sur le **même domaine**.

Avant une utilisation réelle, prévoyez une sauvegarde régulière de la base (`pg_dump`).

---

## 🧬 L'Algorithme de Planning

Le moteur `engine_ga.py` implémente un **Algorithme Génétique** qui :
- Génère des populations de plannings.
- Refuse toute affectation qui enfreint l'une des 9 règles impératives (absence, chevauchement, repos, heures, nuits, certifications…).
- Calcule un **score de qualité** : équité de la charge, nuits d'affilée et préférences.
- Effectue des mutations pour sortir des optimums locaux.
- Optimise les performances avec un cache en mémoire vive.

---

## 📁 Structure du Projet

```text
├── backend/          # Django API & Moteur GA
├── frontend/         # Interface React
├── SQL HOSPIPLAN.sql # Tables et hôpital de démonstration
├── docker-compose.yml # Orchestration Docker
├── render.yaml       # Mise en ligne sur Render
└── README.md         # Documentation principale
```

---

## 👨‍💻 Livrables 
- [x] Versionnement propre via Git.
- [x] Dockerisation (Compose + Dockerfiles).
- [x] Documentation d'installation complète.
- [x] Tests automatiques du serveur et de l'interface.
- [x] Déploiement Cloud (Vercel et Neon).
