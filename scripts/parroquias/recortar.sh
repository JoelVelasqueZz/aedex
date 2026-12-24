#!/bin/sh
# Uso (Git Bash, desde la raíz): sh scripts/parroquias/recortar.sh <carpeta con el shapefile>
set -e
datos=$(cd "$1" && pwd -W 2>/dev/null || pwd)
raiz=$(pwd -W 2>/dev/null || pwd)
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$datos:/datos:ro" -v "$raiz/scripts/parroquias:/s:ro" -v "$raiz/servicios/ms3-inspecciones/datos:/salida" \
  -v vectortrack-ml-pip:/root/.cache/pip -w /tmp python:3.12-slim sh -c "
    pip install -q --root-user-action=ignore --disable-pip-version-check pyshp==2.3.1 pyproj==3.7.2 shapely==2.1.2 numpy==2.3.5
    python -I /s/recortar.py /datos /salida"
