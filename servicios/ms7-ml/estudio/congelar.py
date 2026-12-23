"""Copia las series de datos-service a la salida estándar (JSON comprimido), para que el
estudio se pueda repetir con exactamente los mismos datos."""
import gzip
import json
import sys

from app import config
from app.datos import ClienteDatos

c = config.cargar()
datos = ClienteDatos(c.datos_url, c.jwt_secret).descargar()
texto = json.dumps(datos, sort_keys=True, ensure_ascii=False).encode()
sys.stdout.buffer.write(gzip.compress(texto, mtime=0))
