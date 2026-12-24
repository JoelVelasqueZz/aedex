"""Saca las parroquias de El Oro del archivo oficial. Uso: ver README.md de esta carpeta.

Entrada (no va al repositorio): el shapefile de «Organización Territorial Parroquial».
Salida: servicios/ms3-inspecciones/datos/parroquias.json.gz

La geometría oficial no se rehace: solo pasa de UTM 17S a longitud y latitud y se redondea a
6 decimales (unos 11 cm). `geometria_mapa` es una copia con menos vértices, solo para dibujar.
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import shapefile
import shapely
from pyproj import Transformer
from shapely.geometry import mapping, shape
from shapely.ops import transform

ENTRADA, SALIDA = Path(sys.argv[1]), Path(sys.argv[2])
NOMBRE_SHP = "ORGANIZACION_TERRITORIAL_PARROQUIAL"
FUENTE = {
    "fuente": "Organización Territorial Parroquial, Ministerio de Gobierno del Ecuador (CONALI)",
    "licencia": "CC BY 4.0",
    "edicion": "2026 (03.02.2026)",
    "url": "https://www.datosabiertos.gob.ec/dataset/organizacion-territorial-parroquial",
}
# Los mismos nombres que usa AEDEX en todos los servicios
CANTONES = {
    "0701": "Machala", "0702": "Arenillas", "0703": "Atahualpa", "0704": "Balsas", "0705": "Chilla",
    "0706": "El Guabo", "0707": "Huaquillas", "0708": "Marcabelí", "0709": "Pasaje", "0710": "Piñas",
    "0711": "Portovelo", "0712": "Santa Rosa", "0713": "Zaruma", "0714": "Las Lajas",
}
MENUDAS = {"de", "del", "y"}
# Tolerancia de la copia para dibujar, en grados (unos 60 m)
TOLERANCIA_MAPA = 0.0006


def nombre_propio(texto: str) -> str:
    palabras = texto.strip().lower().split()
    return " ".join(p if i and p in MENUDAS else p.capitalize() for i, p in enumerate(palabras))


def redondear(geometria):
    """A 6 decimales y sin vértices repetidos, que el índice 2dsphere rechaza."""
    g = shapely.remove_repeated_points(transform(lambda x, y: (np.round(x, 6), np.round(y, 6)), geometria))
    if not g.is_valid:
        partes = [p for p in getattr(shapely.make_valid(g), "geoms", [shapely.make_valid(g)]) if p.area > 0]
        g = shapely.union_all(partes)
    return g


def geojson(geometria) -> dict:
    g = geometria if geometria.geom_type == "MultiPolygon" else shapely.MultiPolygon([geometria])
    return mapping(shapely.orient_polygons(g))


def main() -> None:
    lector = shapefile.Reader(str(ENTRADA / NOMBRE_SHP), encoding="utf-8")
    a_grados = Transformer.from_crs("EPSG:32717", "EPSG:4326", always_xy=True).transform
    filas = []
    for i, registro in enumerate(lector.iterRecords()):
        d = registro.as_dict()
        if d["DPA_PROVIN"] != "07":
            continue
        original = shape(lector.shape(i).__geo_interface__)
        grados = transform(a_grados, original)
        final = redondear(grados)
        if abs(final.area - grados.area) > grados.area * 1e-4:
            raise SystemExit(f"{d['DPA_DESPAR']}: al redondear cambia su área; no se publica")
        filas.append({
            "codigo": d["DPA_PARROQ"],
            "nombre": nombre_propio(d["DPA_DESPAR"]),
            "canton": CANTONES[d["DPA_CANTON"]],
            "cabecera": d["txt"].strip() == "CABECERA CANTONAL",
            "area_km2": round(original.area / 1e6, 2),
            "_g": final,
        })

    filas.sort(key=lambda f: f["codigo"])
    if {f["canton"] for f in filas} != set(CANTONES.values()) or sum(f["cabecera"] for f in filas) != 14:
        raise SystemExit("Faltan cantones o cabeceras de El Oro: no se publica")

    # Simplificar juntas conserva las fronteras compartidas
    simples = shapely.coverage_simplify(np.array([f["_g"] for f in filas], dtype=object), TOLERANCIA_MAPA)
    for f, simple in zip(filas, simples):
        g = f.pop("_g")
        f["geometria"] = geojson(g)
        dibujo = transform(lambda x, y: (np.round(x, 5), np.round(y, 5)), simple)
        f["geometria_mapa"] = geojson(shapely.make_valid(shapely.remove_repeated_points(dibujo)))

    SALIDA.mkdir(parents=True, exist_ok=True)
    texto = json.dumps({**FUENTE, "parroquias": filas}, ensure_ascii=False, separators=(",", ":"))
    destino = SALIDA / "parroquias.json.gz"
    destino.write_bytes(gzip.compress(texto.encode("utf-8"), 9, mtime=0))
    print(f"{len(filas)} parroquias en {destino.name}: {destino.stat().st_size / 1e6:.2f} MB")


if __name__ == "__main__":
    main()
