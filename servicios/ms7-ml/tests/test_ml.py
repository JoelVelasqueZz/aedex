"""Fugas, partición temporal, líneas base, suficiencia, contrato con ms6, activación y roles.
Todas las series de estas pruebas son SIMULADAS."""
import time
from datetime import date

import httpx
import jwt
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from app import entrenamiento, eventos, modelo, riesgo, semana
from app.almacen import Almacen
from app.config import Config
from app.datos import ClienteDatos
from app.main import crear_app
from app.servicio import Servicio
from app.variables import SEMANA, VARIABLES, matriz, tabla

SECRETO = "secreto-solo-para-pruebas-de-32-bytes!!"
INICIO = pd.Timestamp("2021-01-03")


def simulada(semanas=300, fase=0.0, preliminares=4):
    """Serie SIMULADA con estacionalidad."""
    casos, clima = [], []
    rng = np.random.default_rng(1)
    for i in range(semanas):
        f = INICIO + i * SEMANA
        anio, n = semana.de_fecha(f.date())
        estado = "PRELIMINAR" if i >= semanas - preliminares else "OK"
        casos.append({"anio": anio, "semana": n, "fechaInicio": f.isoformat() + "Z", "estado": estado,
                      "casos": int(50 + 40 * np.sin(2 * np.pi * i / 52 + fase) + rng.integers(0, 8))})
        clima.append({"anio": anio, "semana": n, "fechaInicio": f.isoformat() + "Z",
                      "lluviaMm": float(rng.random() * 50), "tempMedia": 25.0, "humedad": 80.0})
    return {"casos": casos, "clima": clima}


def test_semana_epidemiologica():
    assert semana.de_fecha(date(2026, 1, 4)) == (2026, 1)
    assert semana.de_fecha(date(2026, 1, 3)) == (2025, 53)


def test_preliminar_y_excluidos_no_son_verdad():
    t = tabla(**simulada(120), excluidos=(2021,))
    assert t["casos"].tail(4).isna().all() and t["publicado"].tail(4).notna().all()
    assert t.index.min().year >= 2022 or t.loc[:"2021-12-26", "casos"].isna().all()


def test_las_variables_no_miran_al_futuro():
    t = tabla(**simulada(200))
    oni = pd.Series(1.0, index=pd.date_range("2020-01-01", "2025-12-01", freq="MS"))
    corte = t.index[120]
    otra = t.copy()
    otra.loc[otra.index > corte, ["casos", "lluvia", "temp", "humedad"]] = 9999.0
    for h in (1, 4, 8):
        a = matriz(t, oni, h, 8, 0).loc[:corte, VARIABLES + ["base_estacional", "base_persistencia"]]
        b = matriz(otra, oni, h, 8, 0).loc[:corte, VARIABLES + ["base_estacional", "base_persistencia"]]
        pd.testing.assert_frame_equal(a, b)


def test_linea_base_estacional():
    t = tabla(**simulada(200))
    x = matriz(t, pd.Series(dtype=float), 3, None, 0)
    origen = t.index[100]
    assert x.at[origen, "base_estacional"] == t["casos"].iloc[100 + 3 - 52]
    assert x.at[origen, "base_persistencia"] == t["casos"].iloc[100]


def test_backtest_es_temporal(monkeypatch):
    tablas = {"A": tabla(**simulada(220)), "B": tabla(**simulada(220, 1.0))}
    visto = []
    original = modelo.ajustar

    def espia(d, receta, semilla):
        visto.append(d["fecha_objetivo"].max())
        return original(d, receta, semilla)

    monkeypatch.setattr(modelo, "ajustar", espia)
    r = modelo.backtest(tablas, pd.Series(dtype=float), modelo.Receta("global", "cambio", None),
                        pd.Timestamp("2023-12-31"), 42, horizontes=[1, 4])
    assert len(r) and (r["origen"] >= r["corte"]).all() and (r["fecha_objetivo"] > r["origen"]).all()
    cortes = sorted(r["corte"].unique())
    assert len(visto) >= len(cortes) and max(visto) <= cortes[-1]
    assert set(modelo.errores(r)) == {"n", "modelo", "base_estacional", "base_persistencia"}


def test_suficiencia():
    t = tabla(**simulada(160))
    hoy = t.index[-1] + 2 * SEMANA
    assert riesgo.suficiencia(t, hoy) is None
    assert "Menos de" in riesgo.suficiencia(t.head(60), hoy)
    assert "Sin datos publicados" in riesgo.suficiencia(t, hoy + 10 * SEMANA)
    hueco = t.copy()
    hueco.iloc[-30:-18, hueco.columns.get_loc("casos")] = np.nan
    assert "Hueco de 12" in riesgo.suficiencia(hueco, hoy)


def test_contrato_con_datos_service():
    def responder(peticion: httpx.Request):
        token = peticion.headers["Authorization"].removeprefix("Bearer ")
        assert jwt.decode(token, SECRETO, algorithms=["HS256"])["rol"] == "SERVICIO"
        ruta = peticion.url.path
        if ruta == "/api/datos/provincias":
            return httpx.Response(200, json=[{"codigo": "EL_ORO", "nombre": "El Oro", "poblacion": 100}])
        if ruta == "/api/datos/series":
            assert peticion.url.params["provincia"] == "EL_ORO"
            return httpx.Response(200, json=simulada(10))
        return httpx.Response(200, json=[])

    d = ClienteDatos("http://ms6", SECRETO, httpx.MockTransport(responder)).descargar()
    assert d["nombres"] == {"EL_ORO": "El Oro"} and len(d["series"]["EL_ORO"]["casos"]) == 10


def test_solo_reemplaza_si_no_empeora():
    def filas(prediccion):
        return pd.DataFrame({"clave": ["A"] * 3, "fecha_objetivo": pd.date_range("2025-01-05", periods=3, freq="7D"),
                             "h": [1] * 3, "real": [10.0] * 3, "modelo": [prediccion] * 3})
    assert entrenamiento.mejora(filas(11), None)
    assert entrenamiento.mejora(filas(11), filas(13))
    assert not entrenamiento.mejora(filas(15), filas(11))


class Memoria:
    """Sustituye a MongoDB."""

    def __init__(self):
        self.modelos, self.pred, self.bt = {}, {}, {}

    def activo(self):
        return next((m for m in self.modelos.values() if m["activo"]), None)

    def backtest_de(self, v):
        return self.bt[v]

    def guardar(self, v, r, activar):
        r = dict(r)
        self.bt[v] = r.pop("_backtest")
        self.pred[v] = r.pop("pronosticos")
        r.pop("_modelos")
        if activar:
            for m in self.modelos.values():
                m["activo"] = False
        self.modelos[v] = {**r, "_id": v, "activo": activar, "creado": "ahora"}

    def pronostico(self, v, p):
        return dict(self.pred[v][p]) if p in self.pred[v] else None

    def pronosticos(self, v):
        return list(self.pred[v].values())

    def historial(self):
        return []

    def ping(self):
        pass


class Datos:
    def descargar(self):
        return {"series": {"EL_ORO": simulada(280), "CARCHI": simulada(40)},
                "nombres": {"EL_ORO": "El Oro", "CARCHI": "Carchi"},
                "poblacion": {"EL_ORO": 100_000, "CARCHI": 100_000}, "enos": [], "fuentes": []}


def test_entrenamiento_completo_roles_y_eventos():
    config = Config(jwt_secret=SECRETO, procesos=2, anios_excluidos=())
    memoria = Memoria()
    hoy = (INICIO + 281 * SEMANA).date()
    s = Servicio(config, Datos(), memoria, entrenar=lambda d, c, _: entrenamiento.entrenar(d, c, hoy))
    assert s.entrenar()["activado"]
    app = crear_app(config, memoria, s)
    c = TestClient(app)

    def cab(rol):
        t = jwt.encode({"rol": rol, "exp": int(time.time()) + 60}, SECRETO, algorithm="HS256")
        return {"Authorization": f"Bearer {t}"}

    assert c.get("/health").status_code == 200
    assert c.get("/api/ml/pronostico").status_code == 401
    assert c.get("/api/ml/pronostico", headers=cab("CIUDADANO")).status_code == 403
    assert c.post("/api/ml/entrenar", headers=cab("SUPERVISOR")).status_code == 403
    r = c.get("/api/ml/pronostico?semanas=4", headers=cab("SUPERVISOR")).json()
    assert r["disponible"] and len(r["pronostico"]) == 4 and len(r["estimaciones"]) == 4
    assert all(p["inferior"] <= p["superior"] for p in r["pronostico"])
    sin = c.get("/api/ml/pronostico?provincia=CARCHI", headers=cab("ADMIN")).json()
    assert not sin["disponible"] and sin["motivo"] and sin["pronostico"] == []
    assert c.get("/api/ml/pronostico?provincia=MARTE", headers=cab("ADMIN")).status_code == 404
    assert len(c.get("/api/ml/riesgo", headers=cab("ADMIN")).json()["provincias"]) == 2
    assert c.get("/api/ml/modelo", headers=cab("ADMIN")).json()["metricas"]["global"]["n"] > 0


def test_varios_eventos_un_entrenamiento():
    class Redis:
        confirmados = []

        def xreadgroup(self, *a, **k):
            return [("eventos:datos", [("1-0", {"tipo": "datos.updated"}), ("2-0", {"tipo": "datos.updated"})])]

        def xack(self, _f, _g, *ids):
            self.confirmados += ids

    class S:
        veces = 0

        def pedir(self):
            self.veces += 1

    r, s = Redis(), S()
    assert eventos.atender(r, s) == 2 and s.veces == 1 and r.confirmados == ["1-0", "2-0"]


def test_backtest_guardado_se_compara_con_el_nuevo():
    """MongoDB entrega las fechas con zona horaria; deben cruzarse con las nuevas, sin ella."""
    fechas = pd.date_range("2025-01-05", periods=3, freq="7D")
    guardadas = [{"clave": "A", "fecha_objetivo": f.tz_localize("UTC").to_pydatetime(), "h": 1,
                  "real": 10.0, "modelo": 11.0} for f in fechas]

    class Coleccion:
        def find(self, *a):
            return guardadas

    a = Almacen("mongodb://localhost:1", "x", "/tmp")
    a.db = type("Db", (), {"backtests": Coleccion()})()
    nuevo = pd.DataFrame({"clave": "A", "fecha_objetivo": fechas, "h": 1, "real": 10.0, "modelo": 10.5})
    assert entrenamiento.mejora(nuevo, a.backtest_de("v"))


def test_nivel_de_riesgo_y_tendencia():
    limites = [2.0, 7.0, 20.0]
    assert riesgo.nivel(1, limites, "ENCIMA") == "BAJO"
    assert riesgo.nivel(10, limites, "ENCIMA") == "ALTO"
    assert riesgo.nivel(30, limites, "ENCIMA") == "MUY_ALTO"
    assert riesgo.nivel(30, limites, "DENTRO") == "MEDIO"
    assert riesgo.tendencia(40, 60) == "SUBE" and riesgo.tendencia(60, 40) == "BAJA"
    assert riesgo.tendencia(100, 110) == "ESTABLE" and riesgo.tendencia(1, 3) == "ESTABLE"


# ---- Semáforo (H3, D3): todas las series son SIMULADAS ----

def _serie_anual(base, ultima, semanas=260, ultimo_preliminar=True):
    """Años con `base` casos por semana y la última semana con `ultima`. Los 3+ años previos
    sirven de referencia."""
    casos = []
    for i in range(semanas):
        f = INICIO + i * SEMANA
        anio, n = semana.de_fecha(f.date())
        ultimo = i == semanas - 1
        casos.append({"anio": anio, "semana": n, "fechaInicio": f.isoformat() + "Z",
                      "estado": "PRELIMINAR" if ultimo and ultimo_preliminar else "OK",
                      "casos": ultima if ultimo else base + (i % 5)})  # P75 ≈ base + 3, P90 ≈ base + 4
    return {"casos": casos, "clima": []}


def _t(base=20, ultima=20, preliminar=True):
    return tabla(**_serie_anual(base, ultima, ultimo_preliminar=preliminar))


def test_semaforo_niveles_en_los_limites():
    from app import semaforo
    assert semaforo.nivel(10, 10, 20) == "VERDE"          # igual al P75: verde
    assert semaforo.nivel(10.1, 10, 20) == "AMARILLO"
    assert semaforo.nivel(20, 10, 20) == "AMARILLO"       # igual al P90: amarillo
    assert semaforo.nivel(20.1, 10, 20) == "NARANJA"
    assert semaforo.nivel(30, 10, 20) == "NARANJA"        # igual a 1,5 × P90: naranja
    assert semaforo.nivel(30.1, 10, 20) == "ROJO"


def test_semaforo_calculado_con_la_referencia_de_anios_anteriores():
    from app import semaforo
    t = _t(base=20, ultima=200)
    hoy = t.index[-1] + SEMANA
    s = semaforo.calcular(t, hoy, [], None, None, "ALTO", None)
    assert s["nivel"] == "ROJO" and s["preliminar"] and s["casos"] == 200
    assert s["referencia"]["anios"] >= 3 and s["referencia"]["p75"] < s["referencia"]["p90"] < 30
    assert [r["codigo"] for r in s["razones"]] == ["CASOS_VS_HABITUAL", "PRELIMINAR"]
    assert s["nivelPanel"] == "ALTO"
    assert semaforo.calcular(_t(20, 20), hoy, [], None, None, "BAJO", None)["nivel"] == "VERDE"


def test_semaforo_sin_datos_suficientes_o_viejos():
    from app import semaforo
    corta = tabla(**_serie_anual(20, 20, semanas=60))
    assert semaforo.calcular(corta, corta.index[-1], [], None, None, "BAJO", None)["nivel"] == "SIN_DATOS"
    t = _t()
    lejos = t.index[-1] + 10 * SEMANA
    s = semaforo.calcular(t, lejos, [], None, None, "BAJO", None)
    assert s["nivel"] == "SIN_DATOS" and "publicados" in s["motivo"]


def test_semaforo_no_lleva_datos_por_persona_ni_diagnostico():
    from app import semaforo
    t = _t(20, 200)
    texto = str(semaforo.calcular(t, t.index[-1] + SEMANA, [], None, None, "ALTO", None)).lower()
    for prohibido in ("usuario", "email", "diagn", "brote", "sospech", "síntoma"):
        assert prohibido not in texto


def test_semaforo_por_la_api_cualquier_rol_con_sesion():
    config = Config(jwt_secret=SECRETO, procesos=2, anios_excluidos=())
    memoria = Memoria()
    hoy = (INICIO + 281 * SEMANA).date()
    s = Servicio(config, Datos(), memoria, entrenar=lambda d, c, _: entrenamiento.entrenar(d, c, hoy))
    s.entrenar()
    c = TestClient(crear_app(config, memoria, s))

    def cab(rol):
        t = jwt.encode({"rol": rol, "exp": int(time.time()) + 60}, SECRETO, algorithm="HS256")
        return {"Authorization": f"Bearer {t}"}

    assert c.get("/api/ml/semaforo").status_code == 401
    for rol in ("CIUDADANO", "TECNICO", "SUPERVISOR", "ADMIN"):
        r = c.get("/api/ml/semaforo", headers=cab(rol))
        assert r.status_code == 200, rol
    cuerpo = r.json()
    assert cuerpo["nivel"] in ("VERDE", "AMARILLO", "NARANJA", "ROJO", "SIN_DATOS")
    assert cuerpo["regla"] and cuerpo["aviso"] and cuerpo["nivelPanel"]
    assert "desactualizado" in cuerpo  # el test usa datos de 2021 a 2026
    assert c.get("/api/ml/semaforo?provincia=CARCHI", headers=cab("CIUDADANO")).json()["nivel"] == "SIN_DATOS"
    assert c.get("/api/ml/semaforo?provincia=MARTE", headers=cab("CIUDADANO")).status_code == 404
    assert c.get("/api/ml/semaforo?provincia=el-oro", headers=cab("CIUDADANO")).status_code == 422
    # Los demás endpoints siguen cerrados a un ciudadano
    assert c.get("/api/ml/pronostico", headers=cab("CIUDADANO")).status_code == 403
    assert c.get("/api/ml/riesgo", headers=cab("TECNICO")).status_code == 403
    # Un modelo anterior al semáforo responde 503, no un color inventado
    memoria.pred[next(iter(memoria.pred))]["EL_ORO"].pop("semaforo")
    assert c.get("/api/ml/semaforo", headers=cab("CIUDADANO")).status_code == 503
