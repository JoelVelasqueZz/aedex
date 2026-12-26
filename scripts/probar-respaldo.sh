#!/usr/bin/env bash
# Prueba un respaldo de respaldo.sh: comprueba las sumas, lo restaura en contenedores aparte y compara los conteos.
# No toca el stack ni sus volúmenes. Si todo cuadra, deja restauracion.txt en el respaldo.
#   bash scripts/probar-respaldo.sh respaldos/<fecha>
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
origen="${1:-}"; origen="${origen%/}"
if [ ! -f "$origen/SHA256SUMS" ] || [ ! -f "$origen/conteos.txt" ]; then morir "uso: $0 respaldos/<fecha>"; fi
(cd "$origen" && sha256sum -c --quiet SHA256SUMS) || morir "la copia está dañada"
echo "Sumas SHA-256: bien"
rm -f "$origen/restauracion.txt"

# En Git Bash, Docker necesita la ruta de Windows
ruta="$(cd "$origen" && { pwd -W 2>/dev/null || pwd; })"
mongo="$(proyecto)-prueba-mongo"; pg="$(proyecto)-prueba-pg"
conteos="$(mktemp)"
quitar() { docker rm -f -v "$mongo" "$pg" >/dev/null 2>&1 || true; }
trap 'quitar; rm -f "$conteos"' EXIT
quitar

# La misma imagen que usa cada base. Sin red: nada de lo restaurado sale de esos contenedores
docker run -d --name "$mongo" --network none -v "$ruta:/r:ro" "$(docker inspect -f '{{.Config.Image}}' "$(dc ps -q mongo1)")" mongod >/dev/null
docker run -d --name "$pg" --network none -v "$ruta:/r:ro" -e POSTGRES_PASSWORD=desechable "$(docker inspect -f '{{.Config.Image}}' "$(dc ps -q postgres)")" >/dev/null
for i in $(seq 90); do
  # Por TCP: durante el arranque inicial PostgreSQL solo escucha en el socket
  if docker exec "$mongo" mongosh --quiet --eval 'db.version()' >/dev/null 2>&1 &&
    docker exec "$pg" pg_isready -q -h 127.0.0.1; then break; fi
  [ "$i" -lt 90 ] || morir "las bases de prueba no arrancaron"
  sleep 1
done

echo "== MongoDB"
for db in $BASES_MONGO; do
  docker exec "$mongo" mongorestore --quiet --stopOnError --gzip "--archive=/r/mongo-$db.archive.gz"
done
# shellcheck disable=SC2016 # es JavaScript
docker exec -e BASES="$BASES_MONGO" "$mongo" mongosh --quiet --eval 'for (const b of process.env.BASES.split(" ")) {
  const d = db.getSiblingDB(b);
  d.getCollectionInfos({ type: { $in: ["collection", "timeseries"] } }).map((c) => c.name).filter((n) => !n.startsWith("system."))
    .forEach((n) => print(`mongo ${b}.${n} ${d.getCollection(n).countDocuments({})}`));
}' | tr -d '\r' >> "$conteos"

echo "== PostgreSQL"
for db in "$(valor AUTH_DB_NAME)" "$(valor TAG_DB_NAME)"; do
  docker exec "$pg" createdb -U postgres -T template0 "$db"
  docker exec "$pg" pg_restore -U postgres --no-owner --no-acl --exit-on-error -d "$db" "/r/postgres-$db.dump"
  printf '%s\n' "select format('select %L, count(*) from %I.%I', 'postgres ${db}.' || schemaname || '.' || tablename, schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1 \\gexec" |
    docker exec -i "$pg" psql -v ON_ERROR_STOP=1 -X -At -F ' ' -U postgres -d "$db" | tr -d '\r' >> "$conteos"
done

diff <(sort "$origen/conteos.txt") <(sort "$conteos") || morir "lo restaurado NO coincide con los conteos del respaldo (< respaldo, > restaurado)"
echo "Restaurado y comparado el $(date -u +%FT%TZ): $(wc -l < "$conteos" | tr -d ' ') colecciones y tablas con los mismos conteos" | tee "$origen/restauracion.txt"
