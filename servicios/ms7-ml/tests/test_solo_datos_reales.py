"""El modelo se entrena solo con lo que publica datos-service (casos y clima reales). Las inspecciones simuladas viven
en otras bases y otros servicios: estas pruebas fallan si alguien le abre un camino hasta ellas."""
import ast
import re
from pathlib import Path

import httpx

from app.datos import ClienteDatos

APP = Path(__file__).resolve().parents[1] / "app"
PERMITIDAS = {"/api/datos/provincias", "/api/datos/series", "/api/datos/enos", "/api/datos/fuentes"}


def _importan(raices: set[str]) -> set[str]:
    """Archivos de app/ que importan alguno de esos paquetes."""
    archivos = set()
    for ruta in APP.rglob("*.py"):
        for nodo in ast.walk(ast.parse(ruta.read_text(encoding="utf-8"))):
            nombres = [a.name for a in nodo.names] if isinstance(nodo, ast.Import) else [nodo.module or ""] if isinstance(nodo, ast.ImportFrom) else []
            if any(n.split(".")[0] in raices for n in nombres):
                archivos.add(ruta.relative_to(APP).as_posix())
    return archivos


def test_la_descarga_solo_llama_a_la_api_de_datos_reales():
    pedidas = []

    def responder(peticion: httpx.Request) -> httpx.Response:
        pedidas.append(peticion.url.path)
        if peticion.url.path == "/api/datos/provincias":
            return httpx.Response(200, json=[{"codigo": "EL_ORO", "nombre": "El Oro", "poblacion": 1}])
        return httpx.Response(200, json=[])

    ClienteDatos("http://datos", "secreto-de-prueba-con-32-caracteres", httpx.MockTransport(responder)).descargar()
    assert set(pedidas) == PERMITIDAS


def test_nadie_mas_sale_a_la_red_ni_abre_otra_base():
    assert _importan({"httpx", "requests", "urllib", "aiohttp", "urllib3"}) == {"datos.py"}
    assert _importan({"pymongo", "motor", "psycopg", "psycopg2", "sqlalchemy"}) == {"almacen.py"}


def test_el_codigo_no_nombra_las_fuentes_simuladas():
    prohibido = re.compile(r"geolab|inspection|inspecciones|notification|datos-demo|conteos_huevos|SIMULADO", re.IGNORECASE)
    con = {r.relative_to(APP).as_posix() for r in APP.rglob("*.py") if prohibido.search(r.read_text(encoding="utf-8"))}
    assert con == set()
