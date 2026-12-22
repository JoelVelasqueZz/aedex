#!/usr/bin/env bash
# Restaura un respaldo sobre el stack ya desplegado. BORRA los datos actuales.
#   bash scripts/restaurar.sh respaldos/<fecha> [--si]
# Necesita el mismo .env del que salió el respaldo (las firmas de los QR dependen de él).
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
origen="${1:-}"; origen="${origen%/}"
if [ ! -f "$origen/SHA256SUMS" ] || [ ! -f "$origen/conteos.txt" ]; then morir "uso: $0 respaldos/<fecha> [--si]"; fi
(cd "$origen" && sha256sum -c --quiet SHA256SUMS) || morir "la copia está dañada"
p="$(proyecto)"

if [ "${2:-}" != --si ]; then
  printf 'Se BORRARÁN los datos del proyecto %s. Escribe "restaurar": ' "$p" >&2
  read -r respuesta
  [ "${respuesta%$'\r'}" = restaurar ] || morir "cancelado"
fi

echo "== detener los servicios"
apps=(caddy panel-web api-gateway auth-service tag-service inspection-service notification-service epi-service datos-service ml-service)
dc up -d --no-build mongo1 mongo2 mongo3 mongo-init redis postgres postgres-init
esperar_sanos "${apps[@]}"
dc stop "${apps[@]}"

echo "== MongoDB"
# shellcheck disable=SC2016 # JavaScript
dc run --rm --no-deps -T -e BASES="$BASES_MONGO" mongo-init mongosh --nodb --quiet --eval 'const e = process.env;
const a = new Mongo(`mongodb://${e.MONGO_ROOT_USER}:${e.MONGO_ROOT_PASSWORD}@mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0&authSource=admin`).getDB("admin");
e.BASES.split(" ").forEach((b) => a.getSiblingDB(b).dropDatabase({ w: "majority" }));' </dev/null
CLAVE="$(valor MONGO_RESPALDO_PASSWORD)"; export CLAVE
for db in $BASES_MONGO; do
  # shellcheck disable=SC2016 # se expande dentro del contenedor
  dc exec -T -e CLAVE mongo1 sh -c 'f=$(mktemp); trap "rm -f $f" EXIT
    printf "password: \"%s\"\n" "$CLAVE" > "$f"
    mongorestore --quiet --stopOnError --config "$f" --username respaldo --authenticationDatabase admin \
      --host rs0/mongo1:27018,mongo2:27019,mongo3:27020 --archive --gzip' < "$origen/mongo-$db.archive.gz"
done
unset CLAVE

echo "== PostgreSQL"
usuario="$(valor POSTGRES_USER)"
restaurar_pg() {
  local db="$1" dueno="$2"
  # Base nueva y vacía: el volcado crea sus propias extensiones (PostGIS)
  dc exec -T postgres dropdb -U "$usuario" --force --if-exists "$db" </dev/null
  dc exec -T postgres createdb -U "$usuario" -T template0 -O "$dueno" "$db" </dev/null
  dc exec -T postgres pg_restore -U "$usuario" -d "$db" --exit-on-error < "$origen/postgres-$db.dump"
}
restaurar_pg "$(valor AUTH_DB_NAME)" "$(valor AUTH_DB_USER)"
restaurar_pg "$(valor TAG_DB_NAME)" "$(valor TAG_DB_USER)"

echo "== volúmenes"
for v in $VOLUMENES; do
  docker run --rm -i -v "${p}_$v:/v" caddy:2-alpine sh -c 'find /v -mindepth 1 -delete && tar xzf - -C /v' < "$origen/volumen-$v.tgz"
done

# Redis solo guarda derivados, sesiones y colas: se vacía y los servicios lo reconstruyen
[ "$(dc exec -T redis redis-cli flushall </dev/null | tr -d '\r')" = OK ] || morir "no se pudo vaciar Redis"

# Antes de arrancar nada: los servicios escriben al levantarse
echo "== comparar conteos"
despues="$(mktemp)"
contar > "$despues"
if diff <(sort "$origen/conteos.txt") <(sort "$despues"); then
  echo "Coinciden $(wc -l < "$despues") colecciones y tablas."
  rm -f "$despues"
else
  morir "los conteos NO coinciden (< respaldo, > restaurado). Los servicios quedan detenidos."
fi

dc up -d
esperar_sanos
echo "Restaurado desde $origen"
