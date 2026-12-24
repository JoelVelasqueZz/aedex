#!/usr/bin/env bash
# Datos de demostración (SIMULADOS) en producción; equivale a datos-demo.ps1. Ver docs/DESPLIEGUE.md.
#   bash scripts/datos-demo.sh sembrar|resembrar [AAAA-MM-DD]    los datos terminan ese día (por defecto, hoy)
#   bash scripts/datos-demo.sh verificar|estado|borrar
# `sembrar` pide una cuenta TECNICO creada antes en el panel. Todo lo que borra lo enseña antes y pide un SI.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
accion="${1:-}"
case "$accion" in sembrar | resembrar | verificar | estado | borrar) ;; *) morir "uso: $0 sembrar|resembrar [AAAA-MM-DD] | verificar|estado|borrar" ;; esac
hoy="$(TZ=America/Guayaquil date +%F)"
fecha="${2:-$hoy}"
[[ "$fecha" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || morir "la fecha va como AAAA-MM-DD"
[[ ! "$fecha" > "$hoy" ]] || morir "el $fecha aún no llega: los datos no pueden terminar en el futuro"

# Ejecuta la CLI de un servicio y devuelve su línea de resultado (JSON)
cli() { dc exec -T -e DATOS_DEMO=si "$1" node dist/demo/cli.js "$2" | tr -d '\r' | grep '^{' | tail -n 1; }

# Lo que se va a borrar, base por base, y la pregunta. Solo sigue si la respuesta es SI
confirmar_borrado() {
  local previa respuesta
  previa="$(cli inspection-service previa </dev/null)"
  [ -n "$previa" ] || morir "no se pudo saber qué se borraría"
  printf '%s\n' "SE VA A BORRAR (solo lo simulado, lote datos-demo; «se_conserva» no se toca):" >&2
  printf '%s\n' "$previa" | sed 's/},/},\n /g' >&2
  printf '%s\n' "$1" >&2
  printf 'Escribe SI para borrar y seguir: ' >&2
  read -r respuesta || respuesta=""
  if [ "${respuesta%$'\r'}" != SI ]; then aviso "Cancelado: no se cambió nada."; exit 0; fi
}

case "$accion" in
  estado)
    echo "tag-service:        $(cli tag-service estado </dev/null)"
    echo "inspection-service: $(cli inspection-service estado </dev/null)"
    exit 0 ;;
  verificar)
    resultado="$(cli inspection-service verificar </dev/null)"
    printf '%s\n' "$resultado" | sed 's/},{/},\n{/g'
    [[ "$resultado" == '{"ok":true'* ]] || morir "los números no coinciden (ver arriba)"
    exit 0 ;;
  borrar)
    confirmar_borrado "También las zonas y ovitrampas simuladas, con sus QR (tag_db)."
    echo "inspection-service: $(cli inspection-service borrar </dev/null)"
    echo "tag-service:        $(cli tag-service borrar </dev/null)"
    exit 0 ;;
esac

confirmar_borrado "Se vuelven a crear hasta el $fecha. Las ovitrampas simuladas conservan su id y su QR."
pedir_cuenta "del técnico"
token="$(entrar)" || morir "no se pudo entrar con esa cuenta"
unset CLAVE

# Pronóstico y lluvia reales de esas semanas: se guardan para que repetir la fecha dé los mismos datos
archivo="datos-demo/entradas/$fecha.json"
if [ ! -s "$archivo" ]; then
  mkdir -p datos-demo/entradas
  entradas="$(printf '{"fecha_fin":"%s"}' "$fecha" | cli inspection-service entradas)"
  [ -n "$entradas" ] || morir "sin pronóstico o sin lluvia (scripts/verificar-pronostico.sh)"
  printf '%s' "$entradas" > "$archivo"
fi

limpiar() { dc exec -T -u root inspection-service rm -rf /tmp/fotos-demo </dev/null || true; }
trap limpiar EXIT
limpiar
dc cp datos-demo/fotos/. inspection-service:/tmp/fotos-demo
manifiesto="$(cli tag-service sembrar </dev/null)"
[ -n "$manifiesto" ] || morir "tag-service no devolvió el manifiesto"
# El manifiesto lleva las firmas de las etiquetas: va por la entrada estándar y no se imprime
printf '{"manifiesto":%s,"token":"%s","fecha_fin":"%s","entradas":%s}' "$manifiesto" "$token" "$fecha" "$(cat "$archivo")" |
  cli inspection-service sembrar || morir "no se sembró (¿el pronóstico ya tiene El Oro? scripts/verificar-pronostico.sh)"
echo "Sembrado (SIMULADO). Comprueba en un minuto: bash scripts/datos-demo.sh verificar"
