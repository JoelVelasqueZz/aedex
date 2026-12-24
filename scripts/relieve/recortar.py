"""Recorta el relieve y los cantones de El Oro para el panel. Uso: ver README.md de esta carpeta.

Entrada (no va al repositorio): dem_W081.tif y dem_W080.tif. Los cantones no se tocan: los pone scripts/parroquias/cantones.py.
Salida: web/public/relieve/alturas.bin y web/public/relieve/cantones.json
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
from rasterio.merge import merge
from rasterio.warp import Resampling, reproject
from rasterio.transform import from_bounds
from scipy.ndimage import gaussian_filter

ENTRADA, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
OESTE, SUR, ESTE, NORTE = -80.50, -3.98, -79.30, -3.0
ANCHO, ALTO = 864, 706
# Medio metro por unidad: basta para la luz y comprime bien
PASO_M = 0.5

def alturas() -> np.ndarray:
    fuentes = [rasterio.open(ENTRADA / f"dem_{t}.tif") for t in ("W081", "W080")]
    datos, transformacion = merge(fuentes)
    destino = np.zeros((ALTO, ANCHO), dtype="float32")
    reproject(datos[0], destino, src_transform=transformacion, src_crs="EPSG:4326",
              dst_transform=from_bounds(OESTE, SUR, ESTE, NORTE, ANCHO, ALTO), dst_crs="EPSG:4326",
              resampling=Resampling.average)
    return np.maximum(gaussian_filter(destino, 0.6), 0)


if __name__ == "__main__":
    h = alturas()
    unidades = np.round(h / PASO_M).astype("<i4")
    # Diferencia con el vecino de la izquierda: comprime mucho mejor
    filtrado = np.diff(unidades, axis=1, prepend=0).astype("<i2")
    bruto = filtrado.tobytes()
    planos = np.frombuffer(bruto, dtype="u1").reshape(-1, 2).T.tobytes()
    (SALIDA / "alturas.bin").write_bytes(gzip.compress(planos, 9, mtime=0))
    previo = json.loads((SALIDA / "cantones.json").read_text(encoding="utf-8"))
    lista = previo["cantones"]
    (SALIDA / "cantones.json").write_text(json.dumps({
        "relieve": {"oeste": OESTE, "sur": SUR, "este": ESTE, "norte": NORTE, "ancho": ANCHO, "alto": ALTO,
                    "pasoM": PASO_M, "maximoM": round(float(h.max()), 1)},
        "atribucion": {
            "relieve": "© DLR e.V. 2010-2014 y © Airbus Defence and Space GmbH 2014-2018, facilitado en el marco de COPERNICUS por la Unión Europea y la ESA; todos los derechos reservados",
            "cantones": previo["atribucion"]["cantones"],
        },
        "cantones": lista,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    assert len(lista) == 14, f"faltan cantones: {len(lista)}"
    print(len(lista), [c["id"] for c in lista], "máx", h.max(), "mín fila norte", h[0].max())
    print("bytes", (SALIDA / "alturas.bin").stat().st_size, (SALIDA / "cantones.json").stat().st_size)
