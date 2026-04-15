# Utiliser une image Python légère
FROM python:3.11-slim

# Définir les variables d'environnement
ENV PYTHONDONTWRITEBYTECODE 1
ENV PYTHONUNBUFFERED 1

# Répertoire de travail
WORKDIR /app

# Installer les dépendances système pour PostgreSQL (psycopg2)
RUN apt-get update && apt-get install -y \
    libpq-dev \
    gcc \
    && rm -rf /var/lib/apt/lists/*

# Installer les dépendances Python
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Copier le code
COPY . .

# Rendre l'entrypoint exécutable
RUN chmod +x entrypoint.sh

# Exposer le port Django
EXPOSE 8000

# Utiliser l'entrypoint pour lancer les migrations et le serveur
ENTRYPOINT ["./entrypoint.sh"]
