#!/usr/bin/env bash
# Emergencia en producción: quita la verificación en dos pasos de una cuenta cuando nadie puede
# restablecerla desde el panel (teléfono y códigos perdidos, o SEGUNDO_FACTOR_CLAVE perdida).
# Muestra id y rol, solo sigue si escribes SI, lo anota y cierra las sesiones de esa cuenta.
# Para el stack local: scripts/restablecer-2fa.ps1
#   bash scripts/restablecer-2fa.sh
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env

printf 'Correo de la cuenta: ' >&2; read -r correo
correo="${correo%$'\r'}"
[[ "$correo" =~ ^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+$ ]] || morir "el correo no es válido"

# El valor entra como variable de psql (:'valor'), no pegado dentro del SQL
consulta() {
  printf '%s\n' "$1" | dc exec -T postgres psql -v ON_ERROR_STOP=1 -v "valor=$2" -X -At \
    -U "$(valor POSTGRES_USER)" -d "$(valor AUTH_DB_NAME)" | tr -d '\r'
}

fila="$(consulta "select id, rol, exists(select 1 from segundo_factor s where s.usuario_id = u.id) from usuario u where lower(email) = lower(:'valor');" "$correo")"
[ -n "$fila" ] || morir "no hay ninguna cuenta con ese correo"
IFS='|' read -r id rol activa <<<"$fila"
[[ "$id" =~ ^[0-9]+$ ]] || morir "respuesta inesperada de PostgreSQL"
estado="no activada"; [ "$activa" = t ] && estado=activada
echo "Cuenta $id, rol $rol, verificación en dos pasos $estado."
printf 'Escribe SI para quitarla y cerrar sus sesiones: ' >&2; read -r respuesta
if [ "${respuesta%$'\r'}" != SI ]; then echo "No se cambió nada."; exit 0; fi

# Una sola sentencia: borra (los códigos caen en cascada) y anota solo si había algo que borrar
consulta "with b as (delete from segundo_factor where usuario_id = :valor returning usuario_id) insert into segundo_factor_registro (usuario_id, actor_id, evento) select usuario_id, null, 'RESTABLECIDO' from b;" "$id" >/dev/null

redis() { dc exec -T redis redis-cli "$@" | tr -d '\r'; }
# La hora del mismo reloj que usa auth-service
{ read -r segundos; read -r micros; } < <(redis TIME)
corte=$((segundos * 1000 + micros / 1000))
minutos="$(valor JWT_EXPIRATION_MINUTES)"
[[ "$minutos" =~ ^[0-9]+$ ]] || minutos=60
redis SET "auth:corte:$id" "$corte" EX $(((minutos + 5) * 60)) >/dev/null
redis DEL "auth:2fa:fallos:$id" "auth:2fa:alta:$id" "auth:2fa:diario:$id" >/dev/null
echo "Listo: la cuenta $id entra sin código (si su rol lo exige, lo activará al entrar) y sus sesiones quedaron cerradas."
