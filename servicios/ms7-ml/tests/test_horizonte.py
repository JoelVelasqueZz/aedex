"""Horizonte largo, semanas que quedan, activación segura y vuelta atrás. Series SIMULADAS."""
import time
from datetime import date

import jwt
import pandas as pd
import pytest
from fastapi.testclient import TestClient

from app import activar, entrenamiento, semaforo
from app.almacen import Almacen
from app.config import Config
from app.main import crear_app
from app.routers import ml
from app.servicio import Servicio
from app.variables import H_MAX, SEMANA, VARIABLES, matriz, tabla

from .test_ml import INICIO, SECRETO, Datos, Memoria, simulada

ENTRENADO = (INICIO + 281 * SEMANA).date()  # las series llegan a la semana 279; las 4 últimas, preliminares


@pytest.fixture(scope="module")
def entrenado():
    config = Config(jwt_secret=SECRETO, procesos=2, anios_excluidos=())
    memoria = Memoria()
    s = Servicio(config, Datos(), memoria, entrenar=lambda d, c, _: entrenamiento.entrenar(d, c, ENTRENADO))
    assert s.entrenar()["activado"]
    cliente = TestClient(crear_app(config, memoria, s))
    token = jwt.encode({"rol": "ADMIN", "exp": int(time.time()) + 600}, SECRETO, algorithm="HS256")
    cliente.headers["Authorization"] = f"Bearer {token}"
    return cliente, next(iter(memoria.pred.values()))["EL_ORO"]


def test_se_aceptan_16_semanas_no_17_y_por_defecto_son_4(entrenado):
    c, _ = entrenado
    assert len(c.get("/api/ml/pronostico").json()["pronostico"]) == 4
    r = c.get("/api/ml/pronostico?semanas=16")
    assert r.status_code == 200
    # Cuatro preliminares ya publicadas y seis por delante: diez desde la última confirmada
    assert [x["horizonte"] for x in r.json()["pronostico"]] == list(range(5, H_MAX + 1))
    assert c.get("/api/ml/pronostico?semanas=17").status_code == 422
    assert c.get("/api/ml/pronostico?semanas=0").status_code == 422
    assert str(H_MAX) in r.json()["errorPorHorizonte"]


@pytest.mark.parametrize("pasadas, quedan", [(0, 4), (2, 4), (3, 3), (4, 2), (5, 1)])
def test_semaforo_con_las_semanas_que_quedan_sin_promediar_las_que_no_existen(entrenado, monkeypatch, pasadas, quedan):
    c, oro = entrenado
    semanas = oro["pronostico"]
    assert len(semanas) == 6
    monkeypatch.setattr(ml, "_hoy", lambda: date.fromisoformat(semanas[pasadas]["fechaInicio"]))
    esperadas = semanas[pasadas:pasadas + quedan]
    s = c.get("/api/ml/semaforo").json()
    assert [x["semana"] for x in s["pronostico"]] == [x["semana"] for x in esperadas]
    promedio = sum(x["casos"] for x in esperadas) / len(esperadas)
    tendencia = next(r for r in s["razones"] if r["codigo"] == "TENDENCIA")
    assert tendencia["promedioPrevisto"] == round(promedio, 1)
    p = c.get("/api/ml/pronostico?semanas=16").json()
    assert p["tendencia"] == tendencia["tendencia"]


def test_con_todo_pasado_se_ven_las_ultimas_para_decir_que_vencio():
    semanas = [{"anio": 2026, "semana": n} for n in range(1, 8)]
    assert semaforo.vigentes(semanas, date(2027, 6, 1)) == semanas[-4:]
    assert semaforo.vigentes([], date(2027, 6, 1)) == []


def test_las_variables_lejanas_no_miran_al_futuro():
    t = tabla(**simulada(200))
    corte = t.index[120]
    otra = t.copy()
    otra.loc[otra.index > corte, ["casos", "lluvia", "temp", "humedad"]] = 9999.0
    columnas = VARIABLES + ["base_estacional", "base_persistencia"]
    a = matriz(t, pd.Series(dtype=float), H_MAX, None, 0).loc[:corte, columnas]
    b = matriz(otra, pd.Series(dtype=float), H_MAX, None, 0).loc[:corte, columnas]
    pd.testing.assert_frame_equal(a, b)


# ---- Activación ----

ORO = {"disponible": True, "pronostico": [{"casos": 1}], "semaforo": {"nivel": "VERDE"}}
SIN_ORO = {"disponible": False, "pronostico": [], "semaforo": {"nivel": "SIN_DATOS"}}


def _filas(prediccion):
    return pd.DataFrame({"clave": ["A"] * 3, "fecha_objetivo": pd.date_range("2025-01-05", periods=3, freq="7D"),
                         "h": [1] * 3, "real": [100.0] * 3, "modelo": [prediccion] * 3})


def _decidir(prediccion, hasta="2026-12-13", oro=ORO, oro_activo=ORO):
    nuevo = {"pronosticos": {"EL_ORO": oro}, "_backtest": _filas(prediccion), "datosHasta": {"fechaInicio": hasta}}
    activo = {"datosHasta": {"fechaInicio": "2026-12-06"}}
    return entrenamiento.decidir(nuevo, activo, _filas(110.0), oro_activo)[0]  # el activo se equivoca en 10


def test_nunca_se_activa_un_modelo_sin_el_oro():
    assert not _decidir(100.0, oro=SIN_ORO)
    assert not _decidir(100.0, oro=SIN_ORO, oro_activo=SIN_ORO)
    assert not _decidir(100.0, oro=None)


def test_si_el_activo_no_tiene_el_oro_se_recupera():
    assert _decidir(150.0, oro_activo=SIN_ORO)
    assert _decidir(150.0, oro_activo=None)


def test_con_datos_nuevos_se_tolera_un_dos_por_ciento():
    assert _decidir(110.2)                          # 2 % más de error y datos más recientes
    assert not _decidir(110.3)                      # 3 %
    assert not _decidir(110.2, hasta="2026-12-06")  # sin datos nuevos, ni el 2 %
    assert _decidir(109.0, hasta="2026-12-06")


class ConHistorial(Memoria):
    antes = None

    def activar(self, v):
        self.antes = self.activo()["_id"]
        for m in self.modelos.values():
            m["activo"] = m["_id"] == v

    def pronostico(self, v, p):
        return self.pred.get(v, {}).get(p)  # como MongoDB: una versión desconocida no tiene nada

    def anterior_activo(self):
        return self.antes

    def historial(self, n=10):
        return sorted(self.modelos.values(), key=lambda m: m["creado"], reverse=True)


def test_volver_al_modelo_anterior(capsys):
    a = ConHistorial()
    for version, oro, activo in (("1", ORO, False), ("2", SIN_ORO, False), ("3", ORO, True)):
        a.modelos[version] = {"_id": version, "creado": version, "activo": activo, "nombreReceta": "r",
                              "datosHasta": {"anio": 2026, "semana": 49}}
        a.pred[version] = {"EL_ORO": oro}
    assert activar.main(["--anterior"], a) == 0 and a.activo()["_id"] == "1"  # salta el que no tiene El Oro
    assert activar.main(["--anterior"], a) == 0 and a.activo()["_id"] == "3"  # y se puede deshacer
    assert activar.main(["2"], a) == 1 and a.activo()["_id"] == "3"
    assert activar.main(["no-existe"], a) == 1 and a.activo()["_id"] == "3"
    assert activar.main(["--lista"], a) == 0
    assert "no se puede activar" in capsys.readouterr().out


def test_al_cambiar_de_modelo_nunca_hay_un_instante_sin_ninguno(tmp_path):
    pasos = []

    class Modelos:
        def find_one(self, *a, **k):
            return {"_id": "viejo"}

        def update_one(self, filtro, cambio):
            pasos.append((filtro["_id"], cambio["$set"]["activo"]))

        def update_many(self, filtro, cambio):
            pasos.append((filtro["_id"]["$ne"], cambio["$set"]["activo"]))

    a = Almacen("mongodb://localhost:1", "x", str(tmp_path))
    a.db = type("Db", (), {"modelos": Modelos()})()
    a.activar("nuevo")
    assert pasos == [("nuevo", True), ("nuevo", False)]
    assert a.anterior_activo() == "viejo"
