#!/usr/bin/env bash
# Funciones comunes de los scripts de producción (se cargan con `source`). No imprimen secretos.
# ENV_FILE (por defecto .env) y COMPOSE_PROJECT_NAME permiten ensayar en otro proyecto.
set -euo pipefail

{ set +x; } 2>/dev/null # aunque se lance con bash -x, no trazar contraseñas
cd "$(dirname "${BASH_SOURCE[0]}")/.."
export MSYS_NO_PATHCONV=1 # solo afecta a Git Bash en Windows
ENV_FILE="${ENV_FILE:-.env}"

aviso() { printf '%s\n' "$*" >&2; }
morir() { aviso "ERROR: $*"; exit 1; }

dc() { docker compose --env-file "$ENV_FILE" -f docker-compose.yml -f docker-compose.prod.yml "$@"; }

# Valor de una variable del archivo de entorno (sin ejecutarlo como shell)
valor() { { grep -E "^$1=" "$ENV_FILE" || true; } | tail -n 1 | cut -d= -f2- | tr -d '\r'; }

exigir_env() {
  [ -f "$ENV_FILE" ] || morir "no existe $ENV_FILE (créalo con scripts/generar-env.sh)"
  if grep -qE '^[A-Z0-9_]+=CAMBIAR' "$ENV_FILE"; then morir "$ENV_FILE todavía tiene marcadores CAMBIAR"; fi
  [ -n "$(valor DOMINIO)" ] || morir "falta DOMINIO en $ENV_FILE"
}

proyecto() { dc config | sed -n 's/^name: //p' | head -n 1; }

# curl contra el Caddy de esta máquina, con el nombre y el certificado reales
# Con DOMINIO_API=otro-nombre pregunta por esa dirección (la app en el navegador)
api() {
  local ruta="$1"; shift
  local dominio puerto opciones=()
  dominio="${DOMINIO_API:-$(valor DOMINIO)}"; puerto="$(valor HTTPS_PUERTO)"; puerto="${puerto:-443}"
  # localhost usa el certificado interno de Caddy (solo para ensayos)
  case "$dominio" in localhost|*.localhost) opciones+=(-k) ;; esac
  curl -sS --max-time 30 "${opciones[@]}" --resolve "$dominio:$puerto:127.0.0.1" "https://$dominio:$puerto$ruta" "$@"
}

json_texto() { local s=${1//\\/\\\\}; printf '%s' "${s//\"/\\\"}"; }

# Pide correo y contraseña sin mostrarla; los deja en CORREO y CLAVE
pedir_cuenta() {
  printf '%s: ' "Correo $1" >&2; read -r CORREO
  printf 'Contraseña: ' >&2; read -rs CLAVE; printf '\n' >&2
  CORREO="${CORREO%$'\r'}"; CLAVE="${CLAVE%$'\r'}"
  if [ -z "$CORREO" ] || [ -z "$CLAVE" ]; then morir "faltan el correo o la contraseña"; fi
}

# Respuesta del primer paso; la contraseña viaja por la entrada estándar, no como argumento
iniciar_sesion() {
  printf '{"email":"%s","password":"%s"}' "$(json_texto "$CORREO")" "$(json_texto "$CLAVE")" |
    api /api/auth/login -H 'content-type: application/json' --data-binary @-
}

campo_json() { sed -n "s/.*\"$1\":\"\([^\"]*\)\".*/\1/p"; }

# Imprime el token. Si la cuenta tiene verificación en dos pasos, pide el código
entrar() {
  local respuesta token pendiente codigo
  respuesta="$(iniciar_sesion)" || return 1
  if [[ "$respuesta" == *'"ALTA_SEGUNDO_FACTOR"'* ]]; then
    aviso "Tu rol exige la verificación en dos pasos: actívala entrando en el panel y repite."
    return 1
  fi
  if [[ "$respuesta" == *'"SEGUNDO_FACTOR"'* ]]; then
    pendiente="$(printf '%s' "$respuesta" | campo_json pendiente)"
    printf 'Código de tu app autenticadora: ' >&2; read -r codigo
    respuesta="$(printf '{"pendiente":"%s","codigo":"%s"}' "$(json_texto "$pendiente")" "${codigo//[!0-9]/}" |
      api /api/auth/segundo-factor -H 'content-type: application/json' --data-binary @-)" || return 1
  fi
  token="$(printf '%s' "$respuesta" | campo_json accessToken)"
  [ -n "$token" ] || return 1
  printf '%s' "$token"
}

# Espera a que los contenedores estén sanos. Argumentos: servicios que no se esperan
esperar_sanos() {
  local limite=$((SECONDS + 600)) pendientes fuera=" $* "
  while :; do
    pendientes="$(dc ps -a --format '{{.Service}} {{.State}} {{.ExitCode}} {{.Health}}' |
      while read -r s estado codigo salud; do
        [[ "$fuera" == *" $s "* ]] && continue
        case "$s" in
          mongo-init | postgres-init) [ "$estado" = exited ] && [ "$codigo" = 0 ] || echo "$s" ;;
          *) [ "$estado" = running ] && [[ -z "$salud" || "$salud" = healthy ]] || echo "$s" ;;
        esac
      done | tr '\n' ' ')"
    [ -z "$pendientes" ] && return 0
    [ "$SECONDS" -lt "$limite" ] || morir "no quedaron sanos: $pendientes(mira docker compose logs)"
    sleep 5
  done
}

# Documentos por colección y filas por tabla, para comparar un respaldo con su restauración
contar() {
  local js db
  # shellcheck disable=SC2016 # es JavaScript: las comillas simples son a propósito
  js='const e = process.env;
const a = new Mongo(`mongodb://${e.MONGO_ROOT_USER}:${e.MONGO_ROOT_PASSWORD}@mongo1:27018,mongo2:27019,mongo3:27020/?replicaSet=rs0&authSource=admin`).getDB("admin");
for (const b of e.BASES.split(" ")) {
  const d = a.getSiblingDB(b);
  d.getCollectionInfos({ type: { $in: ["collection", "timeseries"] } }).map((c) => c.name).filter((n) => !n.startsWith("system.")).sort()
    .forEach((n) => print(`mongo ${b}.${n} ${d.getCollection(n).countDocuments({})}`));
}'
  dc run --rm --no-deps -T -e BASES="$BASES_MONGO" mongo-init mongosh --nodb --quiet --eval "$js" | tr -d '\r' | grep '^mongo '
  for db in "$(valor AUTH_DB_NAME)" "$(valor TAG_DB_NAME)"; do
    printf '%s\n' "select format('select %L, count(*) from %I.%I', 'postgres ${db}.' || schemaname || '.' || tablename, schemaname, tablename) from pg_tables where schemaname not in ('pg_catalog', 'information_schema') order by 1 \\gexec" |
      dc exec -T postgres psql -v ON_ERROR_STOP=1 -X -At -F ' ' -U "$(valor POSTGRES_USER)" -d "$db" | tr -d '\r'
  done
}

# Las usan respaldo.sh y restaurar.sh
# shellcheck disable=SC2034
BASES_MONGO="inspection_db vectortrack_geolab notification_db vectortrack_epi vectortrack_datos vectortrack_ml"
# shellcheck disable=SC2034
VOLUMENES="caddy_data datos-cache ml-modelos"
