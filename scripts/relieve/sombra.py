"""Sombreado plano de El Oro para la silueta del Resumen: lee el recorte ya hecho y escribe sombra.webp.

    python sombra.py web/public/relieve
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

carpeta = Path(sys.argv[1])
m = json.loads((carpeta / "cantones.json").read_text(encoding="utf-8"))["relieve"]
ancho, alto = m["ancho"], m["alto"]
planos = np.frombuffer(gzip.decompress((carpeta / "alturas.bin").read_bytes()), np.uint8)
n = ancho * alto
saltos = (planos[:n].astype(np.uint16) | (planos[n:].astype(np.uint16) << 8)).astype(np.int16)
metros = np.cumsum(saltos.reshape(alto, ancho), axis=1) * m["pasoM"]

celda = (m["norte"] - m["sur"]) / alto * 110_570
dy, dx = np.gradient(metros * 2.2, celda)
normal = np.stack([-dx, dy, np.ones_like(dx)])
normal /= np.linalg.norm(normal, axis=0)
giro, subida = np.radians(315), np.radians(42)
sol = np.array([np.sin(giro) * np.cos(subida), np.cos(giro) * np.cos(subida), np.sin(subida)])
luz = np.clip(np.tensordot(sol, normal, axes=1), 0, 1)
# El llano queda en gris medio: así la capa aclara las laderas al sol y oscurece las otras
gris = np.clip(0.5 + (luz - np.sin(subida)) * 0.95, 0, 1)
Image.fromarray((gris * 255).astype(np.uint8), "L").save(carpeta / "sombra.webp", quality=72, method=6)
print("sombra.webp", (carpeta / "sombra.webp").stat().st_size, "bytes")
