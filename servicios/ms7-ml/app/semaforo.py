"""Semáforo semanal para la app: la semana más reciente frente a la misma época de años anteriores.

Es una regla de este proyecto, no un umbral oficial del MSP. No es el nivel de riesgo del panel
(`riesgo.nivel`): aquel mira el pronóstico de la próxima semana, por 100 000 habitantes y frente
a todas las provincias; este mira lo ya notificado esta semana frente a la historia de la propia
provincia. Los dos pueden diferir y por eso la respuesta lleva también `nivelPanel`.
"""
import numpy as np
import pandas as pd

from . import riesgo, semana
from .variables import SEMANA

NIVELES = ("VERDE", "AMARILLO", "NARANJA", "ROJO")
ANIOS_MINIMOS = 3
ANIOS_MAXIMOS = 14
MARGEN = 1.5  # el naranja llega hasta 1,5 veces el percentil 90


def referencia(t: pd.DataFrame, fecha: pd.Timestamp) -> tuple[list[float], int]:
    """Casos confirmados de la misma semana (±2) en años anteriores y cuántos años aportan."""
    valores, anios = [], 0
    for k in range(1, ANIOS_MAXIMOS + 1):
        centro = fecha - 52 * k * SEMANA
        v = t["casos"].reindex([centro + d * SEMANA for d in range(-2, 3)]).dropna()
        if len(v):
            valores.extend(float(x) for x in v)
            anios += 1
    return valores, anios


def nivel(casos: float, p75: float, p90: float) -> str:
    """Verde hasta el P75, amarillo hasta el P90, naranja hasta 1,5 × P90 y rojo por encima."""
    if casos <= p75:
        return "VERDE"
    if casos <= p90:
        return "AMARILLO"
    return "NARANJA" if casos <= MARGEN * p90 else "ROJO"


def _punto(fecha: pd.Timestamp) -> dict:
    anio, n = semana.de_fecha(fecha.date())
    return {"anio": anio, "semana": n, "fechaInicio": fecha.date().isoformat()}


def calcular(t: pd.DataFrame, hoy: pd.Timestamp, pronostico: list[dict], tendencia: str | None,
             promedio_reciente: float | None, nivel_panel: str, oni: dict | None) -> dict:
    """El semáforo de una provincia. Sin datos suficientes devuelve SIN_DATOS y el motivo."""
    motivo = riesgo.suficiencia(t, hoy)
    if motivo:
        return {"nivel": "SIN_DATOS", "motivo": motivo}
    fecha = t["publicado"].last_valid_index()
    casos = float(t.at[fecha, "publicado"])
    valores, anios = referencia(t, fecha)
    if anios < ANIOS_MINIMOS:
        return {"nivel": "SIN_DATOS", "motivo": f"Menos de {ANIOS_MINIMOS} años para comparar esta semana"}
    p25, p75, p90 = (round(float(x), 1) for x in np.percentile(valores, [25, 75, 90]))
    preliminar = bool(pd.isna(t.at[fecha, "casos"]))
    razones = [{"codigo": "CASOS_VS_HABITUAL", "casos": int(casos), "p25": p25, "p75": p75, "p90": p90}]
    if tendencia and promedio_reciente is not None and pronostico:
        previsto = sum(x["casos"] for x in pronostico) / len(pronostico)
        razones.append({"codigo": "TENDENCIA", "tendencia": tendencia,
                        "promedioReciente": round(promedio_reciente, 1), "promedioPrevisto": round(previsto, 1)})
    if preliminar:
        razones.append({"codigo": "PRELIMINAR"})
    return {
        "nivel": nivel(casos, p75, p90), **_punto(fecha), "casos": int(casos), "preliminar": preliminar,
        "referencia": {"p25": p25, "p75": p75, "p90": p90, "anios": anios},
        "razones": razones,
        # Rango del modelo para las próximas semanas (estimación, no un dato)
        "pronostico": [{"anio": x["anio"], "semana": x["semana"], "inferior": x["inferior"],
                        "superior": x["superior"]} for x in pronostico],
        "nivelPanel": nivel_panel,
        "oni": oni,
    }
