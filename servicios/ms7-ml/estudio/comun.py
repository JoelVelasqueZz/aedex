"""Filas, candidatos, backtest temporal y medidas del estudio. Todo lo que se calcula para
una semana de origen usa solo datos de esa semana o anteriores (se comprueba en `sin_futuro`)."""
import gzip
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.impute import SimpleImputer
from sklearn.linear_model import Ridge
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from app import modelo
from app.entrenamiento import preparar
from app.modelo import REENTRENAR_CADA, MINIMO_FILAS, Receta
from app.variables import SEMANA

HORIZONTES = range(1, 17)
EXCLUIDOS = (2021,)
SEMILLA = 42
# Selección: semanas objetivo de 2023 y 2024. Prueba final: de 2025 en adelante
SELECCION = (pd.Timestamp("2023-01-01"), pd.Timestamp("2024-12-28"))
FINAL_DESDE = pd.Timestamp("2024-12-29")
ACTUAL = Receta("global", "cambio", 12)
REFERENCIAS = ("base_persistencia", "base_promedio", "base_estacional")
CLAVES = ["clave", "origen", "fecha_objetivo", "h"]


def cargar(carpeta: str) -> tuple[dict, str]:
    crudo = (Path(carpeta) / "series.json.gz").read_bytes()
    return json.loads(gzip.decompress(crudo)), hashlib.sha256(crudo).hexdigest()


def tablas_de(datos: dict, hasta: pd.Timestamp | None = None):
    tablas, oni = preparar(datos, EXCLUIDOS)
    if hasta is not None:  # la selección no puede ver nada posterior
        tablas = {p: t.loc[:hasta] for p, t in tablas.items()}
        oni = oni.loc[:hasta]
    return tablas, oni


def promedio_estacional(casos: pd.Series, h: int) -> pd.Series:
    """Media de la misma semana (±2) del objetivo en todos los años anteriores. Indexada por origen."""
    ventana = casos.rolling(5, center=True, min_periods=1).mean()
    previos = pd.concat([ventana.shift(52 * k - h) for k in range(1, 15)], axis=1)
    return previos.mean(axis=1)


def filas(tablas: dict, oni: pd.Series, h: int, rezago_oni) -> pd.DataFrame:
    d = modelo.filas(tablas, oni, h, rezago_oni)
    extra = pd.concat([pd.DataFrame({"clave": p, "origen": t.index, "base_promedio": promedio_estacional(t["casos"], h).to_numpy()})
                       for p, t in tablas.items() if not t.empty], ignore_index=True)
    return d.merge(extra, on=["clave", "origen"], how="left")


# ---- Candidatos. Todos devuelven casos (no logaritmos) ----

LINEALES = ["y0", "d1", "d2", "d3", "est", "clim", "lluvia4", "lluvia4_r4", "temp4", "humedad4", "sen", "cos"]


def _lineales(d: pd.DataFrame) -> pd.DataFrame:
    x = d.copy()
    for r in (1, 2, 3):
        x[f"d{r}"] = x["y0"] - x[f"y{r}"]
    x["est"] = x["estacional"] - x["y0"]
    x["clim"] = np.log1p(x["base_promedio"]) - x["y0"]
    return x[LINEALES]


def predecir_con(candidato: dict, entreno: pd.DataFrame, prueba: pd.DataFrame) -> np.ndarray:
    entreno = entreno[entreno["real"].notna()]
    if candidato["tipo"] == "arbol":
        receta = Receta(**candidato["receta"])
        return modelo.aplicar(modelo.modelos_de(entreno, receta, SEMILLA), prueba, receta)
    m = make_pipeline(SimpleImputer(strategy="median", keep_empty_features=True), StandardScaler(),
                      Ridge(alpha=candidato["alfa"]))
    m.fit(_lineales(entreno), np.log1p(entreno["real"]) - entreno["y0"])
    return np.expm1(np.clip(m.predict(_lineales(prueba)) + prueba["y0"].to_numpy(), 0, 14))


def _pliegue(d, corte, candidato, desde, hasta):
    entreno = d[d["fecha_objetivo"] <= corte]
    prueba = d[(d["origen"] >= corte) & (d["origen"] < corte + REENTRENAR_CADA * SEMANA)
               & (d["fecha_objetivo"] >= desde) & (d["fecha_objetivo"] <= hasta)
               & d["real"].notna() & d["base_estacional"].notna() & d["base_promedio"].notna()]
    if prueba.empty or entreno["real"].notna().sum() < MINIMO_FILAS:
        return None
    r = prueba[["clave", "origen", "fecha_objetivo", "real", *REFERENCIAS]].copy()
    r["modelo"] = predecir_con(candidato, entreno, prueba)
    return r.dropna(subset=["modelo"])


def backtest(tablas, oni, candidato: dict, desde, hasta, procesos: int) -> pd.DataFrame:
    rezago = candidato["receta"]["rezago_oni"] if candidato["tipo"] == "arbol" else None
    inicio = desde - max(HORIZONTES) * SEMANA
    cortes = pd.date_range(inicio, hasta, freq=f"{7 * REENTRENAR_CADA}D")
    tareas = []
    for h in HORIZONTES:
        d = filas(tablas, oni, h, rezago)
        tareas += [(h, delayed(_pliegue)(d, c, candidato, desde, hasta)) for c in cortes]
    salida = Parallel(n_jobs=procesos)(t for _, t in tareas)
    return pd.concat([r.assign(h=h) for (h, _), r in zip(tareas, salida) if r is not None], ignore_index=True)


def mezclar(r: pd.DataFrame, pesos: dict) -> pd.DataFrame:
    """pesos[h] = (modelo, repetir, promedio estacional), sobre log(1 + casos)."""
    w = np.array([pesos[str(h)] for h in r["h"]])
    partes = np.log1p(r[["modelo", "base_persistencia", "base_promedio"]].to_numpy())
    return r.assign(modelo=np.expm1((w * partes).sum(axis=1)))


def pesos_de(r: pd.DataFrame, paso: int = 10) -> dict:
    """Los pesos que dan menor error en `r`, por horizonte, suavizados con los vecinos."""
    rejilla = [(a / paso, b / paso, (paso - a - b) / paso) for a in range(paso + 1) for b in range(paso + 1 - a)]
    crudos = {}
    for h, g in r.groupby("h"):
        partes = np.log1p(g[["modelo", "base_persistencia", "base_promedio"]].to_numpy())
        errores = [np.abs(np.expm1(partes @ np.array(w)) - g["real"].to_numpy()).mean() for w in rejilla]
        crudos[int(h)] = np.array(rejilla[int(np.argmin(errores))])
    return {str(h): [round(float(x), 4) for x in np.mean([crudos[v] for v in (h - 1, h, h + 1) if v in crudos], axis=0)]
            for h in crudos}


# ---- Intervalos del 80 % ----

METODOS_INTERVALO = ("por_horizonte", "por_tamano", "por_provincia")


def _grupo(r: pd.DataFrame, metodo: str) -> pd.Series:
    if metodo == "por_tamano":
        return pd.Series(np.digitize(r["modelo"], [5, 30]), index=r.index).astype(str)
    if metodo == "por_provincia":
        return r["clave"]
    return pd.Series("todas", index=r.index)


def cuantiles(r: pd.DataFrame, metodo: str) -> dict:
    """{(grupo, h): (bajo, alto)} de los residuos en escala logarítmica; con los vecinos de h."""
    residuo = np.log1p(r["real"]) - np.log1p(r["modelo"])
    base = pd.DataFrame({"g": _grupo(r, metodo), "h": r["h"], "e": residuo})
    salida = {}
    for g, sub in base.groupby("g"):
        for h in HORIZONTES:
            vecinos = sub[sub["h"] == h] if metodo == "por_horizonte" else sub[(sub["h"] - h).abs() <= 1]
            if len(vecinos) >= 20:
                salida[(g, h)] = (float(vecinos["e"].quantile(0.1)), float(vecinos["e"].quantile(0.9)))
    for h, sub in base.groupby("h"):  # respaldo para grupos sin filas suficientes
        salida[("*", h)] = (float(sub["e"].quantile(0.1)), float(sub["e"].quantile(0.9)))
    return salida


def dentro(r: pd.DataFrame, q: dict, metodo: str) -> pd.Series:
    limites = np.array([q.get((g, h), q[("*", h)]) for g, h in zip(_grupo(r, metodo), r["h"])])
    base = np.log1p(r["modelo"].to_numpy())
    bajo, alto = np.maximum(np.expm1(base + limites[:, 0]), 0), np.expm1(base + limites[:, 1])
    return pd.Series((r["real"].to_numpy() >= bajo) & (r["real"].to_numpy() <= alto), index=r.index)


# ---- Medidas ----

def es_brote(r: pd.DataFrame, tablas: dict) -> pd.Series:
    """Semana por encima del percentil 75 de la misma época en años anteriores, con 10 casos o más."""
    umbral = {}
    for p, t in tablas.items():
        previos = pd.concat([t["casos"].shift(52 * k + d) for k in range(1, 15) for d in range(-2, 3)], axis=1)
        umbral[p] = previos.quantile(0.75, axis=1)
    u = np.array([umbral[p].get(f, np.nan) for p, f in zip(r["clave"], r["fecha_objetivo"])])
    return pd.Series((r["real"].to_numpy() > u) & (r["real"].to_numpy() >= 10), index=r.index)


def mae(r: pd.DataFrame, col: str = "modelo") -> float:
    return float((r[col] - r["real"]).abs().mean())


def rmse(r: pd.DataFrame, col: str = "modelo") -> float:
    return float(np.sqrt(((r[col] - r["real"]) ** 2).mean()))


def diferencia_por_bloques(a: pd.DataFrame, b: pd.DataFrame, repeticiones: int = 4000) -> list[float]:
    """Error de `a` menos error de `b` (negativo: gana `a`) e intervalo del 95 %, remuestreando
    bloques de 8 semanas: las semanas vecinas no son independientes."""
    j = a.merge(b[CLAVES + ["modelo"]], on=CLAVES, suffixes=("", "_b"))
    d = (j["modelo"] - j["real"]).abs() - (j["modelo_b"] - j["real"]).abs()
    bloque = (j["fecha_objetivo"] - j["fecha_objetivo"].min()).dt.days // 56
    s = d.groupby(bloque).agg(["sum", "count"])
    rng = np.random.default_rng(SEMILLA)
    i = rng.integers(0, len(s), (repeticiones, len(s)))
    medias = s["sum"].to_numpy()[i].sum(axis=1) / s["count"].to_numpy()[i].sum(axis=1)
    return [float(d.mean()), float(np.percentile(medias, 2.5)), float(np.percentile(medias, 97.5))]


def sin_futuro(tablas: dict, oni: pd.Series) -> None:
    """Cambiar el futuro no puede cambiar ninguna variable de una semana anterior."""
    t = tablas["EL_ORO"]
    corte = t.index[-40]
    otra = dict(tablas)
    otra["EL_ORO"] = t.copy()
    otra["EL_ORO"].loc[otra["EL_ORO"].index > corte, ["casos", "lluvia", "temp", "humedad"]] = 9999.0
    columnas = ["y0", "y1", "y3", "estacional", "lluvia4", "temp4", "oni", "base_estacional", "base_persistencia", "base_promedio"]
    for h in (1, 8, 16):
        a, b = (filas(x, oni, h, 12) for x in (tablas, otra))
        for d in (a, b):
            d.drop(d[(d["clave"] != "EL_ORO") | (d["origen"] > corte)].index, inplace=True)
        pd.testing.assert_frame_equal(a[columnas], b[columnas])
