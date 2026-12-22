#!/usr/bin/env bash
# Datos de demostración (SIMULADOS) en producción; equivale a datos-demo.ps1. Ver docs/DESPLIEGUE.md.
#   bash scripts/datos-demo.sh sembrar|resembrar|estado|borrar
# `sembrar` pide una cuenta TECNICO creada antes en el panel.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
accion="${1:-}"
case "$accion" in sembrar | resembrar | estado | borrar) ;; *) morir "uso: $0 sembrar|resembrar|estado|borrar" ;; esac

# Ejecuta la CLI de un servicio y devuelve su línea de resultado (JSON)
cli() { dc exec -T -e DATOS_DEMO=si "$1" node dist/demo/cli.js "$2" | tr -d '\r' | grep '^{' | tail -n 1; }

case "$accion" in
  estado)
    echo "tag-service:        $(cli tag-service estado </dev/null)"
    echo "inspection-service: $(cli inspection-service estado </dev/null)"
    exit 0 ;;
  borrar)
    echo "inspection-service: $(cli inspection-service borrar </dev/null)"
    echo "tag-service:        $(cli tag-service borrar </dev/null)"
    exit 0 ;;
esac

pedir_cuenta "del técnico"
token="$(entrar)" || morir "no se pudo entrar con esa cuenta"
unset CLAVE

limpiar() { dc exec -T -u root inspection-service rm -rf /tmp/fotos-demo </dev/null || true; }
trap limpiar EXIT
limpiar
dc cp datos-demo/fotos/. inspection-service:/tmp/fotos-demo
manifiesto="$(cli tag-service sembrar </dev/null)"
[ -n "$manifiesto" ] || morir "tag-service no devolvió el manifiesto"
# El manifiesto lleva las firmas de las etiquetas: va por la entrada estándar y no se imprime
printf '{"manifiesto":%s,"token":"%s"}' "$manifiesto" "$token" | cli inspection-service sembrar ||
  morir "no se sembró (¿el pronóstico ya tiene El Oro? scripts/verificar-pronostico.sh)"
echo "Sembrado (SIMULADO)."
