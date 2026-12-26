#!/usr/bin/env bash
# Crea el .env de producción con secretos nuevos. No imprime ningún valor ni pisa un .env que exista.
#   bash scripts/generar-env.sh [dominio]      (por defecto aedex.app)
set -euo pipefail
cd "$(dirname "$0")/.."
destino="${ENV_SALIDA:-.env}"
dominio="${1:-aedex.app}"
[ ! -e "$destino" ] || { echo "ERROR: $destino ya existe; no se sobrescribe." >&2; exit 1; }
command -v openssl >/dev/null || { echo "ERROR: falta openssl" >&2; exit 1; }

umask 077
n=0
while IFS= read -r linea || [ -n "$linea" ]; do
  linea="${linea%$'\r'}"
  case "$linea" in
    MONGO_KEYFILE=CAMBIAR) secreto="$(openssl rand -hex 384 | tr -d '\r\n')"; linea="MONGO_KEYFILE=$secreto"; n=$((n + 1)) ;;
    [A-Z]*=CAMBIAR) secreto="$(openssl rand -hex 32 | tr -d '\r\n')"; linea="${linea%CAMBIAR}$secreto"; n=$((n + 1)) ;;
    DOMINIO=*) linea="DOMINIO=$dominio" ;;
    DOMINIO_APP=*) linea="DOMINIO_APP=app.$dominio" ;;
  esac
  printf '%s\n' "$linea"
done < .env.prod.example > "$destino"
chmod 600 "$destino"
echo "Creado $destino con $n secretos nuevos (permisos 600)."
echo "Guárdalo AHORA en tu gestor de contraseñas: no entra en los respaldos."
