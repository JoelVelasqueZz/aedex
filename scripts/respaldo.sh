#!/usr/bin/env bash
# Respalda MongoDB, PostgreSQL y los volúmenes en respaldos/<fecha>. Si .env tiene AZURE_BLOB_URL
# sube la copia con azcopy y la identidad administrada de la VM. El .env NO se incluye.
#   bash scripts/respaldo.sh
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
umask 077
raiz="${RESPALDO_DIR:-respaldos}"
destino="$raiz/$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$destino"
ok=no
# Una copia a medias no debe parecer buena
trap '[ "$ok" = si ] || { aviso "respaldo incompleto, se borra $destino"; rm -rf "$destino"; }' EXIT
p="$(proyecto)"

echo "== conteos"
contar > "$destino/conteos.txt"

echo "== MongoDB"
CLAVE="$(valor MONGO_RESPALDO_PASSWORD)"; export CLAVE
for db in $BASES_MONGO; do
  # La contraseña va en un archivo temporal dentro del contenedor, no como argumento
  # shellcheck disable=SC2016 # se expande dentro del contenedor
  dc exec -T -e CLAVE -e DB="$db" mongo1 sh -c 'f=$(mktemp); trap "rm -f $f" EXIT
    printf "password: \"%s\"\n" "$CLAVE" > "$f"
    mongodump --quiet --config "$f" --username respaldo --authenticationDatabase admin \
      --host rs0/mongo1:27018,mongo2:27019,mongo3:27020 --db "$DB" --archive --gzip' </dev/null > "$destino/mongo-$db.archive.gz"
  [ -s "$destino/mongo-$db.archive.gz" ] || morir "volcado vacío de $db"
done
unset CLAVE

echo "== PostgreSQL"
for db in "$(valor AUTH_DB_NAME)" "$(valor TAG_DB_NAME)"; do
  dc exec -T postgres pg_dump -U "$(valor POSTGRES_USER)" -Fc "$db" </dev/null > "$destino/postgres-$db.dump"
  [ -s "$destino/postgres-$db.dump" ] || morir "volcado vacío de $db"
done

echo "== volúmenes"
for v in $VOLUMENES; do
  docker run --rm -v "${p}_$v:/v:ro" caddy:2-alpine tar czf - -C /v . > "$destino/volumen-$v.tgz"
done

(cd "$destino" && sha256sum conteos.txt ./*.gz ./*.dump ./*.tgz > SHA256SUMS)
ok=si
echo "Respaldo en $destino ($(du -sh "$destino" | cut -f1))"

# Se conservan las 7 copias locales más recientes
copias=("$raiz"/*Z) # el nombre es la fecha: en orden, las más antiguas primero
for ((i = 0; i < ${#copias[@]} - 7; i++)); do rm -rf "${copias[i]}"; done

url="$(valor AZURE_BLOB_URL)"
if [ -n "$url" ]; then
  command -v azcopy >/dev/null || morir "AZURE_BLOB_URL está puesto y falta azcopy"
  AZCOPY_AUTO_LOGIN_TYPE=MSI azcopy copy "$destino" "$url" --recursive --output-level essential
  echo "Subido a Azure Blob."
else
  echo "Sin AZURE_BLOB_URL: la copia está solo en esta máquina; bájala a tu PC."
fi
