#!/usr/bin/env bash
# Crea el primer ADMIN. La contraseña se escribe aquí y llega al contenedor temporal por la
# entrada estándar: no queda en .env, historial, argumentos, variables de Docker ni registros.
#   bash scripts/crear-admin.sh
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env

pedir_cuenta "del administrador"
printf 'Repite la contraseña: ' >&2; read -rs repetida; printf '\n' >&2
[ "$CLAVE" = "${repetida%$'\r'}" ] || morir "las contraseñas no coinciden"
unset repetida
[[ "$CORREO" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || morir "el correo no es válido"
[ "${#CLAVE}" -ge 12 ] || morir "usa al menos 12 caracteres"
[ "$(printf '%s' "$CLAVE" | wc -c)" -le 72 ] || morir "como máximo 72 bytes"

nombre="$(proyecto)-crear-admin"
umask 077
registro="$(mktemp)"
trap 'docker rm -f "$nombre" >/dev/null 2>&1 || true; rm -f "$registro"' EXIT

# AdminSeeder lee ADMIN_PASSWORD: se define dentro del contenedor, leída de la entrada estándar
# shellcheck disable=SC2016 # se ejecuta dentro del contenedor
printf '%s\n' "$CLAVE" | ADMIN_EMAIL="$CORREO" dc run --rm -T --no-deps --name "$nombre" -e ADMIN_EMAIL \
  --entrypoint sh auth-service -c 'IFS= read -r ADMIN_PASSWORD; export ADMIN_PASSWORD; exec java -jar /app/auth-service.jar' \
  >"$registro" 2>&1 &
proceso=$!

creado=no
for _ in $(seq 60); do
  if grep -q 'Administrador inicial creado' "$registro"; then creado=si; break; fi
  if grep -qE 'Started [A-Za-z]+Application' "$registro"; then
    sleep 3
    if grep -q 'Administrador inicial creado' "$registro"; then creado=si; fi
    break
  fi
  kill -0 "$proceso" 2>/dev/null || morir "auth-service no arrancó (revisa: docker compose logs auth-service)"
  sleep 3
done
docker rm -f "$nombre" >/dev/null 2>&1 || true
wait "$proceso" 2>/dev/null || true
if [ "$creado" = no ]; then aviso "No se creó: probablemente ya existe una cuenta con ese correo."; fi

# Con verificación en dos pasos, una contraseña correcta se contesta pidiendo el código o el alta
respuesta="$(iniciar_sesion)" || morir "no se puede entrar con esa cuenta"
case "$respuesta" in
  *'"accessToken"'* | *'SEGUNDO_FACTOR"'*) ;;
  *) morir "no se puede entrar con esa cuenta" ;;
esac
unset CLAVE
echo "Listo: la cuenta entra por https://$(valor DOMINIO)"
