FROM python:3.11-slim

ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1
WORKDIR /app

COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY . .
# Fichiers de la page /admin ; cette clé ne sert qu'à cette étape
RUN DEBUG=True python manage.py collectstatic --noinput && chmod +x entrypoint.sh

# L'application ne tourne pas en administrateur du conteneur
RUN useradd --system --no-create-home hospiplan
USER hospiplan

EXPOSE 8000
ENTRYPOINT ["./entrypoint.sh"]
