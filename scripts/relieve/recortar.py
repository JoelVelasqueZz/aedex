"""Recorta el relieve y los cantones de El Oro para el panel. Uso: ver README.md de esta carpeta.

Entrada (no va al repositorio): dem_W081.tif, dem_W080.tif y cantones.geojson.
Salida: web/public/relieve/alturas.bin y web/public/relieve/cantones.json
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import rasterio
import shapely
from rasterio.merge import merge
from rasterio.warp import Resampling, reproject
from rasterio.transform import from_bounds
from scipy.ndimage import gaussian_filter
from shapely.geometry import mapping, shape

ENTRADA, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
OESTE, SUR, ESTE, NORTE = -80.50, -3.98, -79.30, -3.0
ANCHO, ALTO = 864, 706
# Medio metro por unidad: basta para la luz y comprime bien
PASO_M = 0.5
# El archivo de límites lo escribe sin tilde
NOMBRE = {"Marcabeli": "Marcabelí"}

ID = {
    "Machala": "machala", "Huaquillas": "huaquillas", "Santa Rosa": "santa-rosa", "Arenillas": "arenillas",
    "Pasaje": "pasaje", "El Guabo": "el-guabo", "Piñas": "pinas", "Zaruma": "zaruma", "Portovelo": "portovelo",
    "Balsas": "balsas", "Marcabeli": "marcabeli", "Atahualpa": "atahualpa", "Chilla": "chilla", "Las Lajas": "las-lajas",
}


def alturas() -> np.ndarray:
    fuentes = [rasterio.open(ENTRADA / f"dem_{t}.tif") for t in ("W081", "W080")]
    datos, transformacion = merge(fuentes)
    destino = np.zeros((ALTO, ANCHO), dtype="float32")
    reproject(datos[0], destino, src_transform=transformacion, src_crs="EPSG:4326",
              dst_transform=from_bounds(OESTE, SUR, ESTE, NORTE, ANCHO, ALTO), dst_crs="EPSG:4326",
              resampling=Resampling.average)
    return np.maximum(gaussian_filter(destino, 0.6), 0)


def cantones() -> list[dict]:
    todos = json.loads((ENTRADA / "cantones.geojson").read_text(encoding="utf-8"))["features"]
    caja = shapely.box(-80.9, -4.1, -79.2, -2.9)
    elegidos = [(ID[f["properties"]["shapeName"]], f["properties"]["shapeName"], shapely.make_valid(shape(f["geometry"])))
                for f in todos if f["properties"]["shapeName"] in ID and shape(f["geometry"]).centroid.within(caja)]
    # Simplificar juntos conserva las fronteras compartidas
    simples = shapely.coverage_simplify(np.array([g for *_, g in elegidos], dtype=object), 0.0025)
    salida = []
    for (id_, nombre, _), g in zip(elegidos, simples):
        partes = [p for p in getattr(g, "geoms", [g]) if p.area > 2e-5]
        poligonos = [[[ [round(x, 4), round(y, 4)] for x, y in anillo.coords] for anillo in (p.exterior, *p.interiors)] for p in partes]
        salida.append({"id": id_, "nombre": NOMBRE.get(nombre, nombre), "poligonos": poligonos})
    return sorted(salida, key=lambda c: c["id"])


if __name__ == "__main__":
    h = alturas()
    unidades = np.round(h / PASO_M).astype("<i4")
    # Diferencia con el vecino de la izquierda: comprime mucho mejor
    filtrado = np.diff(unidades, axis=1, prepend=0).astype("<i2")
    bruto = filtrado.tobytes()
    planos = np.frombuffer(bruto, dtype="u1").reshape(-1, 2).T.tobytes()
    (SALIDA / "alturas.bin").write_bytes(gzip.compress(planos, 9, mtime=0))
    lista = cantones()
    (SALIDA / "cantones.json").write_text(json.dumps({
        "relieve": {"oeste": OESTE, "sur": SUR, "este": ESTE, "norte": NORTE, "ancho": ANCHO, "alto": ALTO,
                    "pasoM": PASO_M, "maximoM": round(float(h.max()), 1)},
        "atribucion": {
            "relieve": "© DLR e.V. 2010-2014 y © Airbus Defence and Space GmbH 2014-2018, facilitado en el marco de COPERNICUS por la Unión Europea y la ESA; todos los derechos reservados",
            "cantones": "Límites: INEC y OCHA ROLAC (2019), vía geoBoundaries, CC BY 3.0 IGO, simplificados",
        },
        "cantones": lista,
    }, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    assert len(lista) == 14, f"faltan cantones: {len(lista)}"
    print(len(lista), [c["id"] for c in lista], "máx", h.max(), "mín fila norte", h[0].max())
    print("bytes", (SALIDA / "alturas.bin").stat().st_size, (SALIDA / "cantones.json").stat().st_size)
