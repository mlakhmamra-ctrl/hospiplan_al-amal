# Étape 1 : Construction (Build)
FROM node:20-slim AS build

WORKDIR /app

# Installation des dépendances
COPY package*.json ./
RUN npm install --silent

# Copie du code et compilation (build)
COPY . .
RUN npm run build

# Étape 2 : Production avec Nginx
FROM nginx:stable-alpine

# Copie des fichiers compilés depuis l'étape de build vers Nginx
COPY --from=build /app/dist /usr/share/nginx/html

# Configuration Nginx pour gérer le routage React (SPA)
RUN printf 'server {\n\
    listen 80;\n\
    location / {\n\
        root /usr/share/nginx/html;\n\
        index index.html index.htm;\n\
        try_files $uri $uri/ /index.html;\n\
    }\n\
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
