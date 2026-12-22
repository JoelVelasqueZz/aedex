#!/usr/bin/env bash
# Genera el QR de una ovitrampa con las claves de esta máquina (los de desarrollo no valen aquí).
# Para ovitrampas nuevas usa el panel (Ovitrampas → Generar etiquetas QR): se instalan al escanearlas.
#   bash scripts/generar-qr.sh <nombre>                        # ovitrampa que ya existe
#   bash scripts/generar-qr.sh <nombre> <latitud> <longitud>   # la registra en ese punto
# Pide una cuenta de administración o supervisión. El PNG queda en ~/qr-<nombre>.png.
# shellcheck source=comun.sh
source "$(dirname "$0")/comun.sh"
exigir_env
umask 077
if [ "$#" != 1 ] && [ "$#" != 3 ]; then morir "uso: $0 <nombre> [<latitud> <longitud>]"; fi
nombre="$1"
command -v python3 >/dev/null || morir "falta python3"

pedir_cuenta "de administración o supervisión"
token="$(entrar)" || morir "no se pudo entrar con esa cuenta"
unset CLAVE
# El token va por un archivo temporal de bash, no como argumento
con_token() { api "$@" -H @<(printf 'authorization: Bearer %s\n' "$token"); }

if [ "$#" = 3 ]; then
  cuerpo="$(python3 -c 'import json, sys
print(json.dumps({"tipo": "OVITRAMPA", "nombre": sys.argv[1],
                  "ubicacion": {"type": "Point", "coordinates": [float(sys.argv[3]), float(sys.argv[2])]}}))' "$@" 2>/dev/null)" ||
    morir "la latitud o la longitud no son números"
  respuesta="$(con_token /api/objetos -H 'content-type: application/json' --data-binary "$cuerpo")"
else
  respuesta="$(con_token '/api/objetos?tipo=OVITRAMPA')"
fi

id="$(printf '%s' "$respuesta" | python3 -c 'import json, sys
d = json.load(sys.stdin)
if isinstance(d, dict) and "id" not in d:
    sys.exit(str(d.get("message", d)))
encontrados = [o["id"] for o in (d if isinstance(d, list) else [d]) if o.get("nombre") == sys.argv[1]]
if not encontrados:
    sys.exit("no hay ninguna ovitrampa con ese nombre")
print(encontrados[0])' "$nombre")" || morir "no se obtuvo la ovitrampa"

archivo="$HOME/qr-$(printf '%s' "$nombre" | tr -c 'A-Za-z0-9._-' '_').png"
# La respuesta lleva la firma de la etiqueta: solo se guarda la imagen
con_token "/api/objetos/$id/etiquetas" -H 'content-type: application/json' --data-binary '{"canal":"QR"}' |
  python3 -c 'import base64, json, sys
d = json.load(sys.stdin)
if "qr_png_base64" not in d:
    sys.exit(str(d.get("message", "sin imagen")))
open(sys.argv[1], "wb").write(base64.b64decode(d["qr_png_base64"]))' "$archivo" || morir "no se generó el QR"
echo "QR guardado en $archivo"
