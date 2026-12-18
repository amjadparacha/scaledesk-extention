#!/usr/bin/env bash
# One-time setup of the calendar's own database. Safe to run again.
# Connect as a Postgres admin through the standard variables, for example:
#   PGHOST=localhost PGPORT=5432 PGUSER=postgres PGPASSWORD=... \
#   SCALEDESK_DB_PASSWORD='choose-a-password' ./db/init.sh
# Chatwoot's database and roles are not touched.
set -euo pipefail

: "${SCALEDESK_DB_PASSWORD:?Set SCALEDESK_DB_PASSWORD to the password for the calendar role}"
export SCALEDESK_DB_NAME="${SCALEDESK_DB_NAME:-scaledesk}"
export SCALEDESK_DB_USER="${SCALEDESK_DB_USER:-scaledesk_app}"

# \getenv keeps the password out of the process list
psql -X -v ON_ERROR_STOP=1 -d postgres <<'SQL'
\getenv role SCALEDESK_DB_USER
\getenv db SCALEDESK_DB_NAME
\getenv pw SCALEDESK_DB_PASSWORD

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'role', :'pw')
 WHERE NOT EXISTS (SELECT FROM pg_roles WHERE rolname = :'role') \gexec

SELECT format('ALTER ROLE %I PASSWORD %L', :'role', :'pw') \gexec

SELECT format('CREATE DATABASE %I OWNER %I', :'db', :'role')
 WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = :'db') \gexec
SQL

echo "Database '${SCALEDESK_DB_NAME}' and role '${SCALEDESK_DB_USER}' are ready."
