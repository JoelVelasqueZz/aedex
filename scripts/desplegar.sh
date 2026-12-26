#!/usr/bin/env bash
# Despliega o actualiza: comprueba, respalda, trae el código, compila de uno en uno y verifica.
#   bash scripts/desplegar.sh [--primera-vez] [--sin-pull] [--sin-respaldo]
# --primera-vez deja ml-service detenido hasta cargar los datos (docs/DESPLIEGUE.md).
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"

# Lista los servicios que tienen la clave dada en la configuración final
servicios_con() {
  dc config | awk -v clave="    $1:" '/^services:/ {s=1; next} /^[^ ]/ {s=0}
    s && /^  [^ ].*:$/ {svc=$1; sub(/:$/, "", svc)} s && $0 == clave {print svc}'
}

principal() {
  local primera=no pull=si respaldo=si opcion antes despues s publicados repetir
  for opcion in "$@"; do
    case "$opcion" in
      --primera-vez) primera=si ;;
      --sin-pull) pull=no ;;
      --sin-respaldo) respaldo=no ;;
      *) morir "opción desconocida: $opcion" ;;
    esac
  done

  exigir_env
  dc config -q || morir "la configuración de compose no es válida"
  publicados="$(servicios_con ports | tr '\n' ' ')"
  [ "$publicados" = "caddy " ] || morir "solo Caddy debe publicar puertos y publican: $publicados(¿Docker Compose antiguo?)"

  if [ "$respaldo" = si ] && [ -n "$(dc ps -q mongo1)" ]; then bash scripts/respaldo.sh; fi

  if [ "$pull" = si ]; then
    antes="$(git rev-parse HEAD)"
    git pull --ff-only
    despues="$(git rev-parse HEAD)"
    # Si cambió el código, se sigue con la versión nueva de este script
    if [ "$antes" != "$despues" ]; then
      repetir=(--sin-pull --sin-respaldo)
      if [ "$primera" = si ]; then repetir+=(--primera-vez); fi
      exec bash scripts/desplegar.sh "${repetir[@]}"
    fi
  fi

  # De uno en uno: Maven, Angular y Go a la vez agotan 8 GB
  for s in $(servicios_con build); do
    echo "== compilando $s"
    dc build "$s"
  done

  dc up -d --remove-orphans
  if [ "$primera" = si ]; then dc stop ml-service; esperar_sanos ml-service; else esperar_sanos; fi
  # El Caddyfile está montado: recargar aplica sus cambios sin cortar
  dc exec -T caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile </dev/null

  # La primera vez el certificado puede tardar unos segundos
  for _ in $(seq 30); do
    api /api/config -f >/dev/null 2>&1 && break
    sleep 5
  done
  api /api/config -f >/dev/null || morir "la API no responde por HTTPS (¿DNS, certificado? docker compose logs caddy)"
  api / -f >/dev/null || morir "el panel no responde por HTTPS"
  echo "Desplegado: https://$(valor DOMINIO)"
  local app; app="$(valor DOMINIO_APP)"
  if [ -n "$app" ]; then
    for _ in $(seq 30); do
      DOMINIO_API="$app" api /ngsw.json -f >/dev/null 2>&1 && break
      sleep 5
    done
    DOMINIO_API="$app" api /ngsw.json -f >/dev/null || morir "la app no responde en https://$app (¿registro DNS? docker compose logs caddy)"
    echo "App en el navegador: https://$app"
  fi
  echo "Cobro: para no pagar, apaga la VM desde el portal de Azure (Stop), no con shutdown."
  if [ "$primera" = si ]; then echo "ml-service queda DETENIDO: carga los datos y arráncalo (docs/DESPLIEGUE.md)."; fi
}

principal "$@"
