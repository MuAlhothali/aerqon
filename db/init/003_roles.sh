#!/bin/sh
# Least-privilege login for viewers (HeidiSQL, reports): SELECT only.
# DEMO DATA / SYNTHETIC ENVIRONMENT / NOT CUSTOMER DATA / NO LIVE AWS.
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v reader_password="${AERQON_READER_PASSWORD:?set AERQON_READER_PASSWORD}" <<'SQL'
ALTER DATABASE aerqon SET search_path = aerqon, public;
CREATE ROLE aerqon_reader LOGIN PASSWORD :'reader_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
REVOKE ALL ON DATABASE aerqon FROM PUBLIC;
GRANT CONNECT ON DATABASE aerqon TO aerqon_reader;
GRANT USAGE ON SCHEMA aerqon TO aerqon_reader;
GRANT SELECT ON ALL TABLES IN SCHEMA aerqon TO aerqon_reader;
SQL
