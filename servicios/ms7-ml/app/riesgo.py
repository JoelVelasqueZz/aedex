"""Suficiencia de datos, nivel de riesgo (intensidad frenada por el canal endémico) y tendencia.
Son reglas de este proyecto, no un umbral oficial del MSP."""
import numpy as np
import pandas as pd

from .variables import SEMANA

MINIMO_SEMANAS = 104
HUECO_MAXIMO = 8
ANTIGUEDAD_MAXIMA = 6  # semanas desde la última publicada (incluida preliminar)


def suficiencia(t: pd.DataFrame, hoy: pd.Timestamp) -> str | None:
    """None si hay datos para pronosticar; si no, el motivo."""
    if t.empty or t["casos"].notna().sum() < MINIMO_SEMANAS:
        return f"Menos de {MINIMO_SEMANAS} semanas con dato confirmado"
    if (hoy - t["publicado"].last_valid_index()) // SEMANA > ANTIGUEDAD_MAXIMA:
        return f"Sin datos publicados en las últimas {ANTIGUEDAD_MAXIMA} semanas"
    recientes = t.loc[:t["casos"].last_valid_index(), "casos"].tail(52)
    faltan = recientes.isna()
    hueco = int(faltan.groupby((~faltan).cumsum()).sum().max())
    if hueco > HUECO_MAXIMO:
        return f"Hueco de {hueco} semanas en el último año"
    return None


NIVELES = ("BAJO", "MEDIO", "ALTO", "MUY_ALTO")
ANIOS_DE_REFERENCIA = 4


def canal(t: pd.DataFrame, fecha: pd.Timestamp, casos: float) -> str:
    """Frente a la misma semana (±2) de años anteriores: ENCIMA del percentil 75, DEBAJO del 25
    o DENTRO. Hacen falta tres años."""
    previos, anios = [], 0
    for k in range(1, 15):
        centro = fecha - 52 * k * SEMANA
        v = t["casos"].reindex([centro + d * SEMANA for d in range(-2, 3)]).dropna()
        if len(v):
            previos.extend(v)
            anios += 1
    if anios < 3:
        return "SIN_DATOS"
    bajo, alto = np.percentile(previos, [25, 75])
    if casos > alto:
        return "ENCIMA"
    return "DEBAJO" if casos < bajo else "DENTRO"


def cortes(tablas: dict, poblacion: dict, anio: int) -> list[float]:
    """Percentiles 50, 75 y 90 de la tasa semanal por 100 000 de todas las provincias en los
    cuatro años anteriores a `anio`."""
    tasas = []
    for provincia, t in tablas.items():
        if t.empty:
            continue
        v = t.loc[(t.index.year >= anio - ANIOS_DE_REFERENCIA) & (t.index.year < anio), "casos"].dropna()
        tasas.extend(v / poblacion[provincia] * 100_000)
    if not tasas:
        return []
    return [round(float(x), 2) for x in np.percentile(tasas, [50, 75, 90])]


def nivel(tasa: float, limites: list[float], frente_al_canal: str) -> str:
    if not limites:
        return "SIN_DATOS"
    banda = sum(tasa >= c for c in limites)
    if frente_al_canal in ("DENTRO", "DEBAJO"):
        banda = min(banda, 1)
    return NIVELES[banda]


def tendencia(recientes: float, previstos: float) -> str:
    """Cambia si la diferencia pasa del 15 % y de 3 casos por semana."""
    diferencia = previstos - recientes
    if abs(diferencia) < max(0.15 * recientes, 3):
        return "ESTABLE"
    return "SUBE" if diferencia > 0 else "BAJA"
