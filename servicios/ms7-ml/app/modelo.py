"""Entrenamiento y validación temporal (origen móvil, ventana creciente; nunca aleatoria)."""
from dataclasses import asdict, dataclass

import numpy as np
import pandas as pd
from joblib import Parallel, delayed
from sklearn.ensemble import HistGradientBoostingRegressor

from .variables import H_MAX, SEMANA, VARIABLES, matriz

REENTRENAR_CADA = 13  # semanas
MINIMO_FILAS = 60
METODOS = ("modelo", "base_estacional", "base_persistencia")


@dataclass(frozen=True)
class Receta:
    ambito: str = "global"  # global | provincia
    objetivo: str = "cambio"  # nivel: log1p(casos) | cambio: diferencia con la semana de origen
    rezago_oni: int | None = 12

    def nombre(self) -> str:
        return f"{self.ambito}-{self.objetivo}-oni{self.rezago_oni or 'no'}"

    def dict(self) -> dict:
        return asdict(self)


def filas(tablas: dict[str, pd.DataFrame], oni: pd.Series, h: int, rezago_oni) -> pd.DataFrame:
    partes = []
    for codigo, (provincia, t) in enumerate(sorted(tablas.items())):
        if t.empty:
            continue
        x = matriz(t, oni, h, rezago_oni, codigo)
        x["clave"], x["origen"] = provincia, x.index
        partes.append(x[x["ahora"].notna()])  # sin dato en el origen no se puede pronosticar
    return pd.concat(partes, ignore_index=True)


def _y(d: pd.DataFrame, objetivo: str) -> np.ndarray:
    y = np.log1p(d["real"].to_numpy())
    return y - d["y0"].to_numpy() if objetivo == "cambio" else y


def ajustar(d: pd.DataFrame, receta: Receta, semilla: int) -> HistGradientBoostingRegressor:
    categorias = [v == "provincia" and receta.ambito == "global" for v in VARIABLES]
    m = HistGradientBoostingRegressor(
        learning_rate=0.05, max_iter=200, max_leaf_nodes=15, min_samples_leaf=20,
        l2_regularization=1.0, early_stopping=False, random_state=semilla,
        categorical_features=categorias)
    return m.fit(d[VARIABLES], _y(d, receta.objetivo))


def predecir(m, d: pd.DataFrame, receta: Receta) -> np.ndarray:
    p = m.predict(d[VARIABLES])
    if receta.objetivo == "cambio":
        p = p + d["y0"].to_numpy()
    return np.expm1(np.clip(p, 0, 14))


def modelos_de(d: pd.DataFrame, receta: Receta, semilla: int) -> dict:
    """Un modelo para todas las provincias o uno por provincia (clave None: el global)."""
    d = d[d["real"].notna()]
    if receta.ambito == "global":
        return {None: ajustar(d, receta, semilla)}
    return {p: ajustar(g, receta, semilla) for p, g in d.groupby("clave") if len(g) >= MINIMO_FILAS}


def aplicar(modelos: dict, d: pd.DataFrame, receta: Receta) -> np.ndarray:
    if None in modelos:
        return predecir(modelos[None], d, receta)
    salida = np.full(len(d), np.nan)
    claves = d["clave"].to_numpy()
    for p in np.unique(claves):
        if p in modelos:
            salida[claves == p] = predecir(modelos[p], d[claves == p], receta)
    return salida


def _pliegue(d, corte, receta, semilla):
    entreno = d[d["fecha_objetivo"] <= corte]  # solo objetivos ya conocidos en el corte
    prueba = d[(d["origen"] >= corte) & (d["origen"] < corte + REENTRENAR_CADA * SEMANA)
               & d["real"].notna() & d["base_estacional"].notna()]
    if prueba.empty or entreno["real"].notna().sum() < MINIMO_FILAS:
        return None
    r = prueba[["clave", "origen", "fecha_objetivo", "real", "base_estacional", "base_persistencia"]].copy()
    r["modelo"] = aplicar(modelos_de(entreno, receta, semilla), prueba, receta)
    r["corte"] = corte
    return r.dropna(subset=["modelo"])


def backtest(tablas, oni, receta: Receta, desde: pd.Timestamp, semilla: int, procesos: int = 1,
             horizontes=range(1, H_MAX + 1)) -> pd.DataFrame:
    """Predicciones fuera de muestra para las semanas objetivo a partir de `desde`."""
    fin = max(t.index.max() for t in tablas.values() if not t.empty)
    cortes = pd.date_range(desde - H_MAX * SEMANA, fin, freq=f"{7 * REENTRENAR_CADA}D")
    tareas = []
    for h in horizontes:
        d = filas(tablas, oni, h, receta.rezago_oni)
        tareas += [(h, delayed(_pliegue)(d, c, receta, semilla)) for c in cortes]
    resultados = Parallel(n_jobs=procesos)(t for _, t in tareas)
    partes = [r.assign(h=h) for (h, _), r in zip(tareas, resultados) if r is not None]
    r = pd.concat(partes, ignore_index=True)
    return r[r["fecha_objetivo"] >= desde]


def errores(r: pd.DataFrame) -> dict:
    """MAE y RMSE de cada método sobre las mismas filas."""
    salida = {"n": int(len(r))}
    for m in METODOS:
        e = r[m].to_numpy() - r["real"].to_numpy()
        salida[m] = {"mae": round(float(np.abs(e).mean()), 2), "rmse": round(float(np.sqrt((e ** 2).mean())), 2)}
    return salida


def resumen(r: pd.DataFrame) -> dict:
    return {
        "global": errores(r),
        "porHorizonte": {str(h): errores(g) for h, g in r.groupby("h")},
        "porProvincia": {p: errores(g) for p, g in r.groupby("clave")},
    }


def cuantiles(r: pd.DataFrame) -> dict[int, tuple[float, float]]:
    """Intervalo al 80 %: cuantiles de los residuos del backtest, en escala logarítmica."""
    residuo = np.log1p(r["real"]) - np.log1p(r["modelo"])
    return {int(h): (float(g.quantile(0.1)), float(g.quantile(0.9))) for h, g in residuo.groupby(r["h"])}


def intervalo(prediccion, h: int, q: dict) -> tuple[np.ndarray, np.ndarray]:
    bajo, alto = q[h]
    base = np.log1p(prediccion)
    return np.maximum(np.expm1(base + bajo), 0), np.expm1(base + alto)


def cobertura(r: pd.DataFrame, q: dict) -> float:
    dentro = 0
    for h, g in r.groupby("h"):
        bajo, alto = intervalo(g["modelo"].to_numpy(), int(h), q)
        dentro += int(((g["real"] >= bajo) & (g["real"] <= alto)).sum())
    return round(dentro / len(r), 3)
