#!/usr/bin/env bash
# Cuentas de las 50 personas inventadas (scripts/personas-demo.json) en producción; equivale a cuentas-demo.ps1.
# Lo llama datos-demo.sh. Solo toca cuentas @example.com y no imprime contraseñas ni tokens.
#   bash scripts/cuentas-demo.sh comprobar          las tres claves DEMO_CLAVE_* de .env sirven
#   bash scripts/cuentas-demo.sh crear '<altas>'    crea las que falten, les pone su fecha de alta y devuelve {clave: id}
# Pide una cuenta ADMIN solo si falta alguna. <altas> es lo que devuelve `calendario` de inspection-service.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env

variable_de() {
  case "$1" in
    SUPERVISOR) echo DEMO_CLAVE_SUPERVISORES ;;
    TECNICO) echo DEMO_CLAVE_TECNICOS ;;
    CIUDADANO) echo DEMO_CLAVE_CIUDADANOS ;;
    *) morir "rol inesperado: $1" ;;
  esac
}

claves=()
for rol in SUPERVISOR TECNICO CIUDADANO; do
  v="$(variable_de "$rol")"
  # Producción es pública: más largas que en local. Sin comillas ni espacios, que Docker y este script leerían distinto
  [[ "$(valor "$v")" =~ ^[A-Za-z0-9._-]{12,72}$ ]] || morir "escribe en $ENV_FILE $v: de 12 a 72 letras, números, puntos o guiones"
  claves+=("$(valor "$v")")
done
[ "$(printf '%s\n' "${claves[@]}" | sort -u | wc -l)" -eq 3 ] || morir "las tres DEMO_CLAVE_* deben ser distintas"
unset claves
case "${1:-}" in
  comprobar) exit 0 ;;
  crear) altas="${2:-}"; [ -n "$altas" ] || morir "faltan las fechas de alta" ;;
  *) morir "uso: $0 comprobar | crear '<altas>'" ;;
esac

sql() { dc exec -T postgres psql -v ON_ERROR_STOP=1 -X -At -F '|' -U "$(valor POSTGRES_USER)" -d "$(valor AUTH_DB_NAME)" | tr -d '\r'; }
cuentas() { printf '%s\n' "select email, id, rol from usuario where email like '%@example.com';" | sql; }

# clave|correo|rol|alta|nombre, una persona por línea
# shellcheck disable=SC2016 # es JavaScript
personas="$(printf '{"personas":%s,"altas":%s}' "$(cat scripts/personas-demo.json)" "$altas" |
  dc exec -T inspection-service node -e 'const { personas, altas } = JSON.parse(require("fs").readFileSync(0, "utf8"));
for (const p of personas) {
  if (!/^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(altas[p.clave] ?? "")) throw new Error(`Falta la fecha de alta de ${p.clave}`);
  if (!/^[a-z0-9.]+@example\.com$/.test(p.correo) || !/^[a-z0-9-]+$/.test(p.clave)) throw new Error(`Datos inesperados en ${p.clave}`);
  console.log([p.clave, p.correo, p.rol, altas[p.clave], p.nombre].join("|"));
}' | tr -d '\r')"
[ -n "$personas" ] || morir "no se pudo leer scripts/personas-demo.json"

declare -A id rol_de
leer_cuentas() {
  local c i r
  id=(); rol_de=()
  while IFS='|' read -r c i r; do [ -z "$c" ] || { id[$c]="$i"; rol_de[$c]="$r"; }; done <<<"$(cuentas)"
}
leer_cuentas

nuevas=0; token=""
while IFS='|' read -r clave correo rol _ nombre <&3; do
  [ -z "${id[$correo]:-}" ] || continue
  if [ -z "$token" ]; then
    aviso "Faltan cuentas inventadas. Para crearlas hace falta una cuenta ADMIN."
    pedir_cuenta "del administrador"
    token="$(entrar)" || morir "no se pudo entrar con esa cuenta"
    unset CLAVE
  fi
  cuerpo="$(printf '{"nombre":"%s","email":"%s","password":"%s","rol":"%s"}' "$(json_texto "$nombre")" "$correo" "$(json_texto "$(valor "$(variable_de "$rol")")")" "$rol")"
  # El token y la contraseña van por la entrada estándar de curl, no como argumentos
  codigo="$(printf 'header = "Authorization: Bearer %s"\nheader = "content-type: application/json"\ndata-binary = "%s"\n' "$token" "$(json_texto "$cuerpo")" |
    api /api/auth/users -K - -w '\n%{http_code}' | tail -n 1)"
  [[ "$codigo" == 2* ]] || morir "no se pudo crear $clave (respuesta $codigo). ¿La cuenta es ADMIN? Repetir no duplica las ya creadas."
  nuevas=$((nuevas + 1))
done 3<<<"$personas"
unset token cuerpo
[ "$nuevas" -eq 0 ] || leer_cuentas

mapa=""; cambios="begin;"
while IFS='|' read -r clave correo rol alta _; do
  [ "${rol_de[$correo]:-}" = "$rol" ] || morir "la cuenta de $clave no existe o tiene otro rol"
  mapa+="${mapa:+,}\"$clave\":${id[$correo]}"
  cambios+=" update usuario set creado_en = '$alta' where id = ${id[$correo]} and email like '%@example.com';"
done <<<"$personas"
printf '%s commit;\n' "$cambios" | sql >/dev/null
aviso "Cuentas inventadas: $(wc -l <<<"$personas" | tr -d ' ') ($nuevas nuevas)."
printf '{%s}\n' "$mapa"
