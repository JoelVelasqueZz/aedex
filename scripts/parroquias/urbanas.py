"""Parroquias urbanas de la Prefectura de El Oro, en un archivo aparte. Uso: ver README.md de esta carpeta.

La capa no declara licencia; se usa como información pública (LOTAIP 2023, ver docs/fase5/FUENTES.md).
Entrada: la respuesta GeoJSON del servicio. Salida: datos/urbanas-prefectura/parroquias-urbanas.json.gz
"""
import gzip
import json
import sys
import unicodedata
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import MultiPolygon, mapping, shape

ENTRADA, DATOS = Path(sys.argv[1]), Path(sys.argv[2])
FUENTE = {
    "fuente": "Prefectura de El Oro",
    "licencia": "no declarada por la fuente; información pública (LOTAIP 2023)",
    "url": "https://services3.arcgis.com/i1nLxk851AxyHfXr/arcgis/rest/services/Cantones_y_Parroquias_de_El_Oro/FeatureServer/1",
    "publicada": "2026-11-18",
    "descargada": "2026-12-23",
}
# La fuente escribe en mayúsculas y sin tildes
NOMBRE = {
    "PUERTO BOLIVAR": "Puerto Bolívar", "JAMBELI": "Jambelí", "EL PARAISO": "El Paraíso", "UNION LOJANA": "Unión Lojana",
    "PUERTO JELI": "Puerto Jelí", "JUMON": "Jumón", "BALNEARIO JAMBELI": "Balneario Jambelí", "BOLIVAR": "Bolívar",
    "OCHOA LEON/MATRIZ": "Ochoa León (Matriz)", "LA VICTORIA/LAS LAJAS": "La Victoria (Las Lajas)",
    "9 DE MAYO": "9 de Mayo", "LOMA DE FRANCO": "Loma de Franco",
}
# Comparación con el mapa de resultados del CNE (2023), por código de parroquia
NOTA = {
    "6820": "Incluye el resto rural del cantón, que el CNE deja sin parroquia.",
    "5770": "Incluye el resto rural de la cabecera, que el CNE deja sin parroquia.",
    "7510": "Más grande que en el CNE: llega hasta el límite oficial de 2026.",
    "6900": "Está en la isla: en el archivo oficial ese territorio es de la parroquia rural Jambelí.",
}


def llave(t: str) -> str:
    return unicodedata.normalize("NFD", t).encode("ascii", "ignore").decode().upper()


def multi(g) -> dict:
    partes = [p for p in shapely.get_parts(g) if p.geom_type == "Polygon"]
    return mapping(MultiPolygon(partes))


def main() -> None:
    oficiales = [(p, shape(p["geometria"])) for p in json.loads(gzip.decompress((DATOS / "parroquias.json.gz").read_bytes()))["parroquias"]]
    canton = {llave(p["canton"]): p["canton"] for p, _ in oficiales}
    capa = [f for f in json.loads(ENTRADA.read_text(encoding="utf-8"))["features"] if f["properties"]["ESTADO"] == "URBANA"]
    por_canton: dict[str, list] = {}
    for f in capa:
        por_canton.setdefault(canton[llave(f["properties"]["CANTON"])], []).append(f["properties"] | {"g": shapely.make_valid(shape(f["geometry"]))})
    filas = []
    for c, lista in sorted(por_canton.items()):
        if len(lista) == 1:
            continue  # Una sola urbana es la propia cabecera: ya está en el archivo oficial
        mapa = shapely.coverage_simplify(np.array([p["g"] for p in lista], dtype=object), 0.0002)
        for p, m in sorted(zip(lista, mapa), key=lambda x: x[0]["CODPAR"]):
            dentro, _ = max(oficiales, key=lambda o: o[1].intersection(p["g"]).area)
            filas.append({
                "codigo_cne": p["CODPAR"], "nombre": NOMBRE.get(p["PARROQUIA"], p["PARROQUIA"].title()), "canton": c,
                "parroquia_oficial": dentro["codigo"], "nota": NOTA.get(p["CODPAR"]),
                "geometria": multi(p["g"]), "geometria_mapa": multi(shapely.transform(m, lambda xy: np.round(xy, 5))),
            })
            print(f"{c}: {filas[-1]['nombre']} -> {dentro['nombre']} ({dentro['codigo']})")
    destino = DATOS / "urbanas-prefectura"
    destino.mkdir(exist_ok=True)
    texto = json.dumps({**FUENTE, "parroquias": filas}, ensure_ascii=False, separators=(",", ":"))
    (destino / "parroquias-urbanas.json.gz").write_bytes(gzip.compress(texto.encode("utf-8"), 9, mtime=0))
    print(len(filas), "parroquias urbanas;", (destino / "parroquias-urbanas.json.gz").stat().st_size, "bytes")


if __name__ == "__main__":
    main()
