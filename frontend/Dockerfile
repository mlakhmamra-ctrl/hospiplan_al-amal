# Utiliser l'image Node officielle
FROM node:20-slim

WORKDIR /app

# Copier les fichiers de dépendances
COPY package*.json ./

# Installer les dépendances
RUN npm install --silent

# Copier le reste du code
COPY . .

# Exposer le port par défaut de Vite (5173)
EXPOSE 5173

# Lancer Vite en mode host (indispensable pour Docker)
CMD ["npm", "run", "dev", "--", "--host"]
