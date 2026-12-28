# Étape 1 : Construction (Build)
FROM node:20-slim AS build

WORKDIR /app

# Vite substitutes VITE_* variables while building the static files.
ARG VITE_API_URL
ENV VITE_API_URL=$VITE_API_URL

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
    location /api/ {\n\
        proxy_pass http://backend:8000/api/;\n\
        proxy_set_header Host $http_host;\n\
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;\n\
        proxy_set_header X-Forwarded-Proto $scheme;\n\
    }\n\
}' > /etc/nginx/conf.d/default.conf

EXPOSE 80

CMD ["nginx", "-g", "daemon off;"]
