#!/bin/bash
# Crea, si faltan, el usuario y la base de cada servicio. Es idempotente y lo
# ejecuta el contenedor postgres-init en cada arranque.
# Las contraseñas viajan a psql como variables y nunca se imprimen.
set -euo pipefail
export PGOPTIONS='-c client_min_messages=warning'

crear_base() {
  local db="$1" usr="$2" pass="$3"
  psql -v ON_ERROR_STOP=1 -q -X -d postgres -v db="$db" -v usr="$usr" -v pass="$pass" <<'SQL'
SELECT NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'usr') AS crear_usuario \gset
\if :crear_usuario
  CREATE USER :"usr" WITH PASSWORD :'pass';
  \echo 'usuario' :usr 'creado'
\else
  \echo 'usuario' :usr 'ya existía'
\endif
SELECT NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'db') AS crear_base \gset
\if :crear_base
  CREATE DATABASE :"db" OWNER :"usr";
  \echo 'base' :db 'creada'
\else
  \echo 'base' :db 'ya existía'
\endif
SQL
}

crear_base "$AUTH_DB_NAME" "$AUTH_DB_USER" "$AUTH_DB_PASSWORD"
crear_base "$TAG_DB_NAME" "$TAG_DB_USER" "$TAG_DB_PASSWORD"

# PostGIS solo lo puede instalar el superusuario
psql -v ON_ERROR_STOP=1 -q -X -d "$TAG_DB_NAME" -c 'CREATE EXTENSION IF NOT EXISTS postgis'
echo "PostGIS listo en $TAG_DB_NAME"
