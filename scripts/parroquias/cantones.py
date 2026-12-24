"""Une las parroquias oficiales por cantón. Uso: ver README.md de esta carpeta.

Entrada: servicios/ms3-inspecciones/datos/parroquias.json.gz
Salida: los cantones de web/public/relieve/cantones.json y servicios/ms2-etiquetas/src/cantones/limites.ts
"""
import gzip
import json
import sys
from pathlib import Path

import numpy as np
import shapely
from shapely.geometry import mapping, shape

RAIZ = Path(sys.argv[1])
ID = {
    "Arenillas": "arenillas", "Balsas": "balsas", "Huaquillas": "huaquillas", "Atahualpa": "atahualpa", "Chilla": "chilla",
    "El Guabo": "el-guabo", "Las Lajas": "las-lajas", "Machala": "machala", "Marcabelí": "marcabeli", "Pasaje": "pasaje",
    "Piñas": "pinas", "Portovelo": "portovelo", "Santa Rosa": "santa-rosa", "Zaruma": "zaruma",
}
CABECERA = """// Límites cantonales de El Oro: unión de las parroquias oficiales de cada cantón.
// Fuente: Ministerio de Gobierno del Ecuador (CONALI), Organización Territorial Parroquial, 03/02/2026, CC BY 4.0.
// https://www.datosabiertos.gob.ec/dataset/organizacion-territorial-parroquial
// Simplificados con tolerancia de 0,0002° (unos 22 m), los tramos compartidos una sola vez, y 5 decimales.
// Lo genera scripts/parroquias/cantones.py. No editar a mano.

export interface Canton {
  id: string;
  canton: string;
  /** Código oficial (DPA) del cantón. */
  dpa: string;
  /** [longitud, latitud], cerrado. */
  anillo: [number, number][];
}

export const CANTONES: Canton[] = [
"""


def unir(parroquias: list[dict], campo: str) -> dict:
    return {c: shapely.union_all([shape(p[campo]) for p in parroquias if p["canton"] == c]) for c in ID}


def unico(nombre: str, g) -> list:
    """El anillo exterior; se detiene si el cantón no es una sola pieza sin huecos."""
    if g.geom_type != "Polygon" or g.interiors or not g.is_valid:
        raise SystemExit(f"{nombre}: no es un polígono simple ({g.geom_type})")
    return mapping(g)["coordinates"][0]


def redondear(formas: list) -> list:
    return [shapely.transform(g, lambda xy: np.round(xy, 5)) for g in formas]


def main() -> None:
    datos = json.loads(gzip.decompress((RAIZ / "servicios/ms3-inspecciones/datos/parroquias.json.gz").read_bytes()))
    parroquias = datos["parroquias"]
    dpa = {p["canton"]: p["codigo"][:4] for p in parroquias}
    assert set(dpa) == set(ID), "faltan cantones"

    # Panel: los mismos trazos que las parroquias, para que las líneas coincidan
    panel = redondear(list(unir(parroquias, "geometria_mapa").values()))
    archivo = RAIZ / "web/public/relieve/cantones.json"
    territorio = json.loads(archivo.read_text(encoding="utf-8"))
    territorio["atribucion"]["cantones"] = "Límites: Ministerio de Gobierno del Ecuador (CONALI), Organización Territorial Parroquial, 03/02/2026, CC BY 4.0, simplificados"
    territorio["cantones"] = sorted(
        ({"id": ID[c], "nombre": c, "poligonos": [[unico(c, g)]]} for c, g in zip(ID, panel)), key=lambda c: c["id"])
    archivo.write_text(json.dumps(territorio, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    # Zonas de respaldo de tag-service: desde la geometría oficial, simplificando a la vez los 14
    oficiales = unir(parroquias, "geometria")
    zonas = redondear(list(shapely.coverage_simplify(np.array(list(oficiales.values()), dtype=object), 0.0002)))
    if not shapely.coverage_is_valid(np.array(zonas, dtype=object)):
        raise SystemExit("las zonas se solapan o dejan huecos")
    filas = [f"  {{ id: 'canton-{ID[c]}', canton: '{c}', dpa: '{dpa[c]}', anillo: {json.dumps(unico(c, g), separators=(',', ':'))} }},\n"
             for c, g in zip(ID, zonas)]
    (RAIZ / "servicios/ms2-etiquetas/src/cantones/limites.ts").write_text(CABECERA + "".join(filas) + "];\n", encoding="utf-8")
    for c, g in zip(ID, zonas):
        print(f"{c}: {len(g.exterior.coords)} puntos, difiere {100 * g.symmetric_difference(oficiales[c]).area / oficiales[c].area:.2f} % del oficial")
    print("cantones.json", archivo.stat().st_size, "bytes")


if __name__ == "__main__":
    main()
