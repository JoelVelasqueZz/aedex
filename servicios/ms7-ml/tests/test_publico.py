"""La dirección pública del nivel: sin sesión, solo dos datos y los mismos de la app. Series SIMULADAS."""
import time
from datetime import date, timedelta

import jwt
import pytest
from fastapi.testclient import TestClient

from app import entrenamiento
from app.config import Config
from app.main import crear_app
from app.riesgo import ANTIGUEDAD_MAXIMA
from app.routers import ml
from app.servicio import Servicio

from .test_horizonte import ENTRENADO
from .test_ml import SECRETO, Datos, Memoria

RUTA = "/api/publico/semaforo"


@pytest.fixture(scope="module")
def cliente():
    config = Config(jwt_secret=SECRETO, procesos=2, anios_excluidos=())
    memoria = Memoria()
    s = Servicio(config, Datos(), memoria, entrenar=lambda d, c, _: entrenamiento.entrenar(d, c, ENTRENADO))
    assert s.entrenar()["activado"]
    return TestClient(crear_app(config, memoria, s))


def de_la_app(c):
    t = jwt.encode({"rol": "CIUDADANO", "exp": int(time.time()) + 60}, SECRETO, algorithm="HS256")
    return c.get("/api/ml/semaforo", headers={"Authorization": f"Bearer {t}"}).json()


def test_sin_sesion_da_solo_el_nivel_y_la_fecha_de_la_app(cliente, monkeypatch):
    monkeypatch.setattr(ml, "_hoy", lambda: ENTRENADO)
    app = de_la_app(cliente)
    assert app["nivel"] in ("VERDE", "AMARILLO", "NARANJA", "ROJO")
    r = cliente.get(RUTA)
    assert r.status_code == 200
    assert r.json() == {"nivel": app["nivel"], "fechaInicio": app["fechaInicio"]}
    assert r.headers["cache-control"] == "public, max-age=300"
    # Siempre El Oro: no se puede pedir otra provincia
    assert cliente.get(f"{RUTA}?provincia=CARCHI").json() == r.json()


def test_con_el_dato_viejo_no_hay_nivel(cliente, monkeypatch):
    monkeypatch.setattr(ml, "_hoy", lambda: ENTRENADO)
    inicio = date.fromisoformat(de_la_app(cliente)["fechaInicio"])
    limite = inicio + timedelta(weeks=ANTIGUEDAD_MAXIMA)
    monkeypatch.setattr(ml, "_hoy", lambda: limite)
    assert cliente.get(RUTA).json()["nivel"] != "SIN_DATOS"
    monkeypatch.setattr(ml, "_hoy", lambda: limite + timedelta(weeks=1))
    assert cliente.get(RUTA).json() == {"nivel": "SIN_DATOS", "fechaInicio": None}


def test_es_de_solo_lectura(cliente):
    for metodo in ("post", "put", "patch", "delete"):
        assert getattr(cliente, metodo)(RUTA).status_code == 405


def test_sin_modelo_responde_503():
    vacio = TestClient(crear_app(Config(jwt_secret=SECRETO), Memoria(), None))
    assert vacio.get(RUTA).status_code == 503
