#!/bin/bash
# Una base y un usuario por servicio. Solo corre con el volumen vacío.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v db="$AUTH_DB_NAME" -v usr="$AUTH_DB_USER" -v pass="$AUTH_DB_PASSWORD" <<'SQL'
CREATE USER :"usr" WITH PASSWORD :'pass';
CREATE DATABASE :"db" OWNER :"usr";
SQL
