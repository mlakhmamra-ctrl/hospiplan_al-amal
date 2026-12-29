#!/bin/sh
set -eu

python manage.py migrate --noinput

# --timeout : l'auto-planning d'une longue période peut dépasser 30 secondes
exec gunicorn config.wsgi:application --bind "0.0.0.0:${PORT:-8000}" --workers 2 --threads 4 --timeout 180
