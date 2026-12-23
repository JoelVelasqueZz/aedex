"""Volver a un modelo ya guardado, sin reentrenar.

  python -m app.activar --lista
  python -m app.activar --anterior      # el que estaba activo antes
  python -m app.activar <versión>

Un reentrenamiento posterior (al cargar datos nuevos) puede volver a cambiar el activo.
"""
import sys

from . import config as configuracion
from .almacen import Almacen
from .entrenamiento import PROVINCIA_OBLIGATORIA, hay_pronostico

HISTORIAL = 100


def utilizable(almacen, version: str) -> bool:
    return hay_pronostico(almacen.pronostico(version, PROVINCIA_OBLIGATORIA))


def anterior(almacen) -> str | None:
    """El que estaba activo antes; si no consta, el guardado más reciente anterior al activo."""
    activo = almacen.activo()
    previos = [m["_id"] for m in almacen.historial(HISTORIAL) if not activo or m["creado"] < activo["creado"]]
    candidatas = [almacen.anterior_activo(), *previos]
    return next((v for v in candidatas
                 if v and v != (activo or {}).get("_id") and utilizable(almacen, v)), None)


def cambiar(almacen, version: str) -> None:
    if not utilizable(almacen, version):
        raise ValueError(f"{version} no tiene pronóstico y semáforo de El Oro: no se activa")
    almacen.activar(version)


def main(argumentos: list[str], almacen) -> int:
    if argumentos == ["--lista"]:
        for m in almacen.historial(HISTORIAL):
            print(m["_id"], "ACTIVO " if m["activo"] else "       ",
                  "datos hasta {anio}-{semana:02d}".format(**m["datosHasta"]), m["nombreReceta"],
                  "" if utilizable(almacen, m["_id"]) else "(no se puede activar)")
        return 0
    if len(argumentos) != 1:
        print(__doc__, file=sys.stderr)
        return 2
    version = anterior(almacen) if argumentos[0] == "--anterior" else argumentos[0]
    if version is None:
        print("No hay un modelo anterior que se pueda activar", file=sys.stderr)
        return 1
    try:
        cambiar(almacen, version)
    except ValueError as e:
        print(e, file=sys.stderr)
        return 1
    print("activo:", version)
    return 0


if __name__ == "__main__":
    c = configuracion.cargar()
    sys.exit(main(sys.argv[1:], Almacen(c.mongo_uri, c.mongo_db, c.modelos_dir)))
