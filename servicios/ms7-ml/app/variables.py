"""Series semanales y variables del modelo. Todo lo que se calcula para un origen t usa
solo datos de t o anteriores."""
import numpy as np
import pandas as pd

SEMANA = pd.Timedelta(weeks=1)
# Semanas desde la última confirmada: hasta donde el estudio de docs/fase5 sostiene la estimación.
# De la 8 en adelante el intervalo sale más ancho de lo debido: el panel y la app las marcan
H_MAX = 10

VARIABLES = ["y0", "y1", "y2", "y3", "estacional", "lluvia4", "lluvia4_r4", "temp4",
             "temp4_r4", "humedad4", "sen", "cos", "oni", "provincia"]


def tabla(casos: list[dict], clima: list[dict], excluidos: tuple[int, ...] = ()) -> pd.DataFrame:
    """Una fila por semana (sin saltos). `casos` es la verdad confirmada: las semanas
    preliminares, en revisión, excluidas o sin dato quedan vacías, nunca en cero."""
    def marco(filas):
        d = pd.DataFrame(filas)
        if d.empty:
            return d
        d["fecha"] = pd.to_datetime(d["fechaInicio"], utc=True).dt.tz_localize(None)
        # El calendario de OBSALUD tiene una semana 53 en 2021 que cae sobre la 1 de 2022
        return d.sort_values(["fecha", "anio"]).drop_duplicates("fecha", keep="last").set_index("fecha")

    c = marco([f for f in casos if f["anio"] not in excluidos])
    k = marco(clima)
    if c.empty:
        return pd.DataFrame(columns=["casos", "publicado", "lluvia", "temp", "humedad"],
                            index=pd.DatetimeIndex([]), dtype=float)
    fechas = pd.date_range(c.index.min(), c.index.max(), freq="7D")
    t = pd.DataFrame(index=fechas)
    t["publicado"] = c["casos"].where(c["estado"] != "REVISION_MANUAL").reindex(fechas).astype(float)
    t["casos"] = c["casos"].where(c["estado"] == "OK").reindex(fechas).astype(float)
    for destino, origen in (("lluvia", "lluviaMm"), ("temp", "tempMedia"), ("humedad", "humedad")):
        t[destino] = k[origen].reindex(fechas).astype(float) if not k.empty else np.nan
    return t


def oni_mensual(filas: list[dict]) -> pd.Series:
    return pd.Series({pd.Timestamp(f["anio"], f["mes"], 1): float(f["oni"]) for f in filas},
                     dtype=float).sort_index()


def matriz(t: pd.DataFrame, oni: pd.Series, h: int, rezago_oni: int | None, provincia: int) -> pd.DataFrame:
    """Una fila por semana de origen, para predecir h semanas después."""
    y = np.log1p(t["casos"])
    x = pd.DataFrame(index=t.index)
    for r in range(4):
        x[f"y{r}"] = y.shift(r)
    x["estacional"] = y.shift(52 - h)  # la misma semana del año anterior al objetivo
    lluvia4 = t["lluvia"].rolling(4, min_periods=3).sum()
    temp4 = t["temp"].rolling(4, min_periods=3).mean()
    x["lluvia4"], x["lluvia4_r4"] = lluvia4, lluvia4.shift(4)
    x["temp4"], x["temp4_r4"] = temp4, temp4.shift(4)
    x["humedad4"] = t["humedad"].rolling(4, min_periods=3).mean()
    objetivo = t.index + h * SEMANA
    angulo = 2 * np.pi * objetivo.dayofyear.to_numpy() / 365.25
    x["sen"], x["cos"] = np.sin(angulo), np.cos(angulo)
    if rezago_oni is None or oni.empty:
        x["oni"] = np.nan
    else:
        meses = (t.index - rezago_oni * SEMANA).to_period("M").to_timestamp()
        x["oni"] = oni.reindex(meses).to_numpy()
    x["provincia"] = float(provincia)
    x["fecha_objetivo"] = objetivo
    x["real"] = t["casos"].shift(-h)
    x["ahora"] = t["casos"]
    # Líneas base: la misma semana del año anterior (o la media de los años que haya) y repetir
    previas = pd.concat([t["casos"].shift(52 * k - h) for k in range(1, 15)], axis=1)
    x["base_estacional"] = previas.iloc[:, 0].fillna(previas.iloc[:, 1:].mean(axis=1))
    x["base_persistencia"] = t["casos"]
    return x
