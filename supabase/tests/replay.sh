#!/usr/bin/env bash
# Rejoue toutes les migrations sur un PostgreSQL vierge (avec une imitation minimale de Supabase), puis lance les tests SQL.
# Usage : PGHOST=localhost PGUSER=postgres PGPASSWORD=... ./supabase/tests/replay.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
DB="${TEST_DB:-aitech_test}"
psql -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/stub.sql
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
for f in $(ls supabase/migrations/*.sql | sort); do
  # pg_cron et pg_net n'existent que sur Supabase : leurs fonctions sont imitées dans stub.sql
  sed -E 's/^\s*create extension[^;]*pg_(net|cron)[^;]*;//I' "$f" > "$TMP/$(basename "$f")"
  psql -q -d "$DB" -v ON_ERROR_STOP=1 -f "$TMP/$(basename "$f")" >/dev/null || { echo "ÉCHEC migration $f"; exit 1; }
done
echo "Migrations rejouées : $(psql -d "$DB" -Atc "select count(*) from pg_tables where schemaname='public'") tables."
psql -q -d "$DB" -v ON_ERROR_STOP=1 -f supabase/tests/security.sql
echo "Tests de sécurité SQL : OK"
