#!/bin/bash

# Attendre que la base de données soit prête (optionnel mais recommandé)
echo "Attente de la base de données..."
# On pourrait ajouter un test de connexion ici avec nc ou pg_isready

# Appliquer les migrations
echo "Application des migrations..."
python manage.py migrate --noinput

# Lancer le serveur
echo "Lancement du serveur..."
exec python manage.py runserver 0.0.0.0:8000
