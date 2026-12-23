#!/bin/sh
# Uso (Git Bash, desde la raíz): sh scripts/relieve/recortar.sh <carpeta con las tres descargas>
set -e
datos=$(cd "$1" && pwd -W 2>/dev/null || pwd)
raiz=$(pwd -W 2>/dev/null || pwd)
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$datos:/datos:ro" -v "$raiz/scripts/relieve:/s:ro" -v "$raiz/web/public/relieve:/salida" \
  -v vectortrack-ml-pip:/root/.cache/pip -w /tmp python:3.12-slim sh -c "
    (apt-get update -qq && apt-get install -y -qq libexpat1 >/dev/null 2>&1) &
    pip install -q --root-user-action=ignore --disable-pip-version-check rasterio==1.4.3 shapely==2.1.2 scipy==1.16.3 numpy==2.3.5
    wait
    python -I /s/recortar.py /datos /salida"
