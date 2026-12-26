#!/usr/bin/env bash
# Datos de demostración (SIMULADOS) en producción; equivale a datos-demo.ps1. Ver docs/DATOS-DEMO.md.
#   bash scripts/datos-demo.sh sembrar|resembrar [AAAA-MM-DD]    los datos terminan ese día (por defecto, hoy)
#   bash scripts/datos-demo.sh verificar|estado|borrar
# Necesita las 22 fotos de datos-demo/fotos y las claves DEMO_CLAVE_* en .env. Crea las 50 cuentas inventadas que
# falten (solo entonces pide una cuenta ADMIN). Todo lo que borra lo enseña antes y pide un SI.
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

# Las alertas y los indicadores llegan por eventos: el servicio espera a que estén al día
verificar() {
  local resultado
  resultado="$(cli inspection-service verificar </dev/null)"
  printf '%s\n' "$resultado" | sed 's/},{/},\n{/g'
  [[ "$resultado" == '{"ok":true'* ]] || morir "los números no coinciden (ver arriba). Si el panel estaba abierto al sembrar, espera 5 minutos y repite con verificar"
}

case "$accion" in
  estado)
    echo "tag-service:        $(cli tag-service estado </dev/null)"
    echo "inspection-service: $(cli inspection-service estado </dev/null)"
    exit 0 ;;
  verificar)
    verificar
    exit 0 ;;
  borrar)
    confirmar_borrado "También las zonas y ovitrampas simuladas, con sus QR (tag_db)."
    echo "inspection-service: $(cli inspection-service borrar </dev/null)"
    echo "tag-service:        $(cli tag-service borrar </dev/null)"
    exit 0 ;;
esac

# Lo que falta se dice antes de preguntar y de borrar nada
faltan=""
for foto in {llanta,tanque,recipiente,maceta,botella,canaleta}-{1..3} ovitrampa-{1..4}; do
  hay=no
  for ext in jpg jpeg png webp; do if [ -s "datos-demo/fotos/$foto.$ext" ]; then hay=si; fi; done
  [ "$hay" = si ] || faltan+=" $foto"
done
[ -z "$faltan" ] || morir "faltan fotos en datos-demo/fotos:$faltan"
bash scripts/cuentas-demo.sh comprobar
case "$(date -d "$fecha" +%u)" in
  7 | 1) aviso "AVISO: en domingo o lunes la semana en curso sale sin visitas; conviene una fecha de miércoles a sábado." ;;
esac

confirmar_borrado "Se vuelven a crear hasta el $fecha. Las ovitrampas simuladas conservan su id y su QR."

echo "1. Personas inventadas y sesión de un técnico"
sin_firmas="$(cli tag-service manifiesto </dev/null)"
calendario="$(printf '{"manifiesto":%s,"fecha_fin":"%s"}' "$sin_firmas" "$fecha" | cli inspection-service calendario)"
[ -n "$calendario" ] || morir "inspection-service no devolvió el calendario"
altas="$(printf '%s' "$calendario" |
  dc exec -T inspection-service node -p 'JSON.stringify(JSON.parse(require("fs").readFileSync(0, "utf8")).altas)' | tr -d '\r')"
personas="$(bash scripts/cuentas-demo.sh crear "$altas")"
# Quién instaló cada ovitrampa: tag-service guarda el id de la cuenta
# shellcheck disable=SC2016 # es JavaScript
instalaciones="$(printf '{"calendario":%s,"personas":%s}' "$calendario" "$personas" |
  dc exec -T inspection-service node -e 'const { calendario, personas } = JSON.parse(require("fs").readFileSync(0, "utf8"));
console.log(JSON.stringify({ instalaciones: calendario.instalaciones.map(({ objeto_id, tecnico, en, precision }) => {
  if (!personas[tecnico]) throw new Error("Sin cuenta: " + tecnico);
  return { objeto_id, usuario_id: personas[tecnico], en, precision };
}) }));' | tr -d '\r')"
[ -n "$instalaciones" ] || morir "no se pudieron repartir las instalaciones"
# Las leen las funciones de comun.sh
# shellcheck disable=SC2034
CORREO="$(sed -n 's/.*"clave": "sim-tecnico-1".*"correo": "\([^"]*\)".*/\1/p' scripts/personas-demo.json)"
# shellcheck disable=SC2034
CLAVE="$(valor DEMO_CLAVE_TECNICOS)"
token="$(entrar)" || morir "no se pudo entrar con el primer técnico. Si cambiaste DEMO_CLAVE_TECNICOS después de crear las cuentas, vuelve a la anterior"
unset CLAVE

echo "2. Fotos y datos de partida hasta el $fecha"
# Pronóstico y lluvia reales de esas semanas: se guardan para que repetir la fecha dé los mismos datos.
# En su carpeta, sin versionar: las de datos-demo/entradas son del stack local y chocarían al actualizar
archivo="datos-demo/entradas/servidor/$fecha.json"
if [ ! -s "$archivo" ]; then
  mkdir -p "$(dirname "$archivo")"
  entradas="$(printf '{"fecha_fin":"%s"}' "$fecha" | cli inspection-service entradas)"
  [ -n "$entradas" ] || morir "sin pronóstico o sin lluvia (scripts/verificar-pronostico.sh)"
  printf '%s' "$entradas" > "$archivo"
fi

limpiar() { dc exec -T -u root inspection-service rm -rf /tmp/fotos-demo </dev/null || true; }
trap limpiar EXIT
limpiar
dc cp datos-demo/fotos/. inspection-service:/tmp/fotos-demo

echo "3. Zonas, ovitrampas y etiquetas QR (tag-service)"
manifiesto="$(printf '%s' "$instalaciones" | cli tag-service sembrar)"
[ -n "$manifiesto" ] || morir "tag-service no devolvió el manifiesto"

echo "4. Visitas, reportes y geobase según el pronóstico (inspection-service)"
# El manifiesto lleva las firmas de las etiquetas: va por la entrada estándar y no se imprime
printf '{"manifiesto":%s,"token":"%s","fecha_fin":"%s","entradas":%s,"personas":%s}' "$manifiesto" "$token" "$fecha" "$(cat "$archivo")" "$personas" |
  cli inspection-service sembrar || morir "no se sembró (¿el pronóstico ya tiene El Oro? scripts/verificar-pronostico.sh)"

echo "5. Comprobar que los números coinciden en todas las pantallas"
verificar
echo "Sembrado (SIMULADO) hasta el $fecha."
