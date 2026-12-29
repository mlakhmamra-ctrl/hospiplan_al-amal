#!/bin/sh
set -eu

# The repository provides the complete schema and demo data. Load it only for
# an empty database, so deploy restarts never overwrite data created online.
if ! psql "$DATABASE_URL" -tAc "SELECT to_regclass('public.service')" | grep -q service; then
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -q -o /dev/null -f /app/SQL-HOSPIPLAN.sql
fi

exec ./entrypoint.sh
