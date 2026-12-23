"""Un entrenamiento completo: elegir receta, medirla y preparar los pronósticos.

La receta se elige con las semanas de 2024 y se mide con las de 2025 en adelante, para no
elegir y medir con los mismos datos.
"""
from datetime import date

import pandas as pd

from . import modelo, riesgo, semaforo, semana
from .modelo import Receta
from .variables import H_MAX, SEMANA, oni_mensual, tabla

SELECCION = pd.Timestamp("2023-12-31")  # primera semana de 2024
EVALUACION = pd.Timestamp("2024-12-29")  # primera semana de 2025
SEMANAS_TENDENCIA = 4  # la tendencia y el semáforo miran como mucho las cuatro siguientes
PROVINCIA_OBLIGATORIA = "EL_ORO"  # nunca se activa un modelo que la deje sin pronóstico
TOLERANCIA_DATOS_NUEVOS = 1.02  # con datos más recientes se admite hasta un 2 % más de error


def preparar(datos: dict, excluidos) -> tuple[dict, pd.Series]:
    tablas = {p: tabla(s["casos"], s["clima"], excluidos) for p, s in datos["series"].items()}
    return tablas, oni_mensual(datos["enos"])


def _partes(r: pd.DataFrame):
    return r[r["fecha_objetivo"] < EVALUACION], r[r["fecha_objetivo"] >= EVALUACION]


def elegir(tablas, oni, semilla, procesos) -> tuple[Receta, pd.DataFrame, list[dict]]:
    probadas: list[tuple[Receta, pd.DataFrame, float]] = []

    def probar(receta):
        r = modelo.backtest(tablas, oni, receta, SELECCION, semilla, procesos)
        mae = modelo.errores(_partes(r)[0])["modelo"]["mae"]
        probadas.append((receta, r, mae))

    for objetivo in ("nivel", "cambio"):
        for rezago in (None, 8, 12, 16):
            probar(Receta("global", objetivo, rezago))
    mejor = min(probadas, key=lambda p: p[2])[0]
    probar(Receta("provincia", mejor.objetivo, mejor.rezago_oni))
    receta, r, _ = min(probadas, key=lambda p: p[2])
    tabla_recetas = [{"receta": x.nombre(), "maeSeleccion": mae,
                      "maeEvaluacion": modelo.errores(_partes(y)[1])["modelo"]["mae"]}
                     for x, y, mae in probadas]
    return receta, r, tabla_recetas


def _punto(fecha: pd.Timestamp) -> dict:
    anio, n = semana.de_fecha(fecha.date())
    return {"anio": anio, "semana": n, "fechaInicio": fecha.date().isoformat()}


def pronosticar(tablas, oni, receta, q, semilla, hoy: pd.Timestamp, poblacion, limites,
                ultimo_oni=None) -> tuple[dict, dict]:
    ultima = max(t["publicado"].last_valid_index() for t in tablas.values() if not t.empty)
    modelos, matrices = {}, {}
    for h in range(1, H_MAX + 1):
        matrices[h] = modelo.filas(tablas, oni, h, receta.rezago_oni)
        modelos[h] = modelo.modelos_de(matrices[h], receta, semilla)
    salida = {}
    for provincia, t in tablas.items():
        p = {"provincia": provincia, "disponible": False, "motivo": riesgo.suficiencia(t, hoy),
             "observado": [], "estimaciones": [], "pronostico": [], "nivelRiesgo": "SIN_DATOS",
             "tendencia": None, "referenciaTendencia": None}
        salida[provincia] = p
        if not t.empty:
            p["observado"] = [{**_punto(f), "casos": int(v), "preliminar": bool(pd.isna(t.at[f, "casos"]))}
                              for f, v in t["publicado"].dropna().tail(52).items()]
        if p["motivo"]:
            p["semaforo"] = semaforo.calcular(t, hoy, [], None, None, "SIN_DATOS", ultimo_oni)
            continue
        origen = t["casos"].last_valid_index()
        p["ultimaSemanaConfirmada"] = _punto(origen)
        for h in range(1, H_MAX + 1):
            fecha = origen + h * SEMANA
            d = matrices[h]
            d = d[(d["clave"] == provincia) & (d["origen"] == origen)]
            valor = modelo.aplicar(modelos[h], d, receta)
            if not len(valor) or pd.isna(valor[0]):
                continue
            bajo, alto = modelo.intervalo(valor, h, q)
            tasa = float(valor[0]) / poblacion[provincia] * 100_000
            frente = riesgo.canal(t, fecha, float(valor[0]))
            punto = {**_punto(fecha), "horizonte": h, "casos": round(float(valor[0]), 1),
                     "inferior": round(float(bajo[0]), 1), "superior": round(float(alto[0]), 1),
                     "tasaPor100000": round(tasa, 2), "canal": frente,
                     "nivelRiesgo": riesgo.nivel(tasa, limites, frente)}
            p["pronostico" if fecha > ultima else "estimaciones"].append(punto)
        if p["pronostico"]:
            p["disponible"], p["nivelRiesgo"] = True, p["pronostico"][0]["nivelRiesgo"]
            confirmadas = t["casos"].dropna().tail(4)
            promedio = float(confirmadas.mean())
            siguientes = p["pronostico"][:SEMANAS_TENDENCIA]
            p["tendencia"] = riesgo.tendencia(promedio, sum(x["casos"] for x in siguientes) / len(siguientes))
            p["referenciaTendencia"] = {"semanas": [_punto(f) for f in confirmadas.index],
                                        "casosPromedio": round(promedio, 1)}
        else:
            p["motivo"] = "El modelo no tiene datos suficientes de esta provincia"
        p["semaforo"] = semaforo.calcular(t, hoy, p["pronostico"][:SEMANAS_TENDENCIA], p["tendencia"],
                                          (p["referenciaTendencia"] or {}).get("casosPromedio"),
                                          p["nivelRiesgo"], ultimo_oni)
    return salida, modelos


def entrenar(datos: dict, config, hoy: date) -> dict:
    tablas, oni = preparar(datos, config.anios_excluidos)
    receta, r, recetas = elegir(tablas, oni, config.semilla, config.procesos)
    seleccion, evaluacion = _partes(r)
    q = modelo.cuantiles(r)
    anio = max(t["publicado"].last_valid_index() for t in tablas.values() if not t.empty).year
    limites = riesgo.cortes(tablas, datos["poblacion"], anio)
    ultimo_oni = max(datos["enos"], key=lambda f: (f["anio"], f["mes"])) if datos["enos"] else None
    pronosticos, modelos = pronosticar(tablas, oni, receta, q, config.semilla, pd.Timestamp(hoy),
                                       datos["poblacion"], limites,
                                       {k: ultimo_oni[k] for k in ("anio", "mes", "oni")} if ultimo_oni else None)
    metricas = modelo.resumen(evaluacion)
    metricas["coberturaIntervalo80"] = modelo.cobertura(evaluacion, modelo.cuantiles(seleccion))
    for p, s in pronosticos.items():
        m = metricas["porProvincia"].get(p)
        s["error"] = m
        s["errorPorHorizonte"] = {str(h): modelo.errores(g)
                                  for h, g in evaluacion[evaluacion["clave"] == p].groupby("h")}
        s["mejoraLineaBase"] = bool(m) and m["modelo"]["mae"] < m["base_estacional"]["mae"]
        s["mejoraPersistencia"] = bool(m) and m["modelo"]["mae"] < m["base_persistencia"]["mae"]

    sensibilidad = None
    if config.anios_excluidos:
        completas, _ = preparar(datos, ())
        con_todo = modelo.backtest(completas, oni, receta, EVALUACION, config.semilla, config.procesos)
        sensibilidad = {"incluyendo": list(config.anios_excluidos), **modelo.errores(con_todo)}

    return {
        "receta": receta.dict(), "nombreReceta": receta.nombre(), "semilla": config.semilla,
        "aniosExcluidos": list(config.anios_excluidos), "recetas": recetas, "metricas": metricas,
        "sensibilidad": sensibilidad, "ultimoOni": ultimo_oni,
        "cortesRiesgo": limites, "conSemaforo": True,
        # Qué aportó El Niño: la misma receta con y sin él, medida en 2025 en adelante
        "aporteOni": {x["receta"]: x["maeEvaluacion"] for x in recetas
                      if x["receta"].startswith(f"global-{receta.objetivo}-")},
        "datosHasta": _punto(max(t["publicado"].last_valid_index() for t in tablas.values() if not t.empty)),
        "pronosticos": pronosticos,
        "_modelos": modelos, "_backtest": evaluacion[["clave", "fecha_objetivo", "h", "real", "modelo"]],
    }


def mejora(nuevo: pd.DataFrame, activo: pd.DataFrame | None) -> bool:
    """Compara los dos modelos solo en las filas (provincia, semana, horizonte) que comparten."""
    if activo is None:
        return True
    claves = ["clave", "fecha_objetivo", "h"]
    j = nuevo.merge(activo[claves + ["modelo"]], on=claves, suffixes=("", "_activo"))
    if j.empty:
        return False
    error = lambda col: (j[col] - j["real"]).abs().mean()
    return bool(error("modelo") <= error("modelo_activo") + 1e-9)


def casi_igual(nuevo: pd.DataFrame, activo: pd.DataFrame, tope: float) -> bool:
    """El error nuevo no pasa de `tope` veces el del activo, en las filas que comparten."""
    claves = ["clave", "fecha_objetivo", "h"]
    j = nuevo.merge(activo[claves + ["modelo"]], on=claves, suffixes=("", "_activo"))
    if j.empty:
        return False
    error = lambda col: (j[col] - j["real"]).abs().mean()
    return bool(error("modelo") <= tope * error("modelo_activo") + 1e-9)


def hay_pronostico(p: dict | None) -> bool:
    """La provincia se ve: con pronóstico en el panel y con semáforo en la app."""
    return bool(p and p.get("disponible") and p.get("pronostico") and p.get("semaforo"))


def decidir(resultado: dict, activo: dict | None, previo: pd.DataFrame | None,
            obligatoria_activa: dict | None) -> tuple[bool, str]:
    """¿El modelo recién entrenado reemplaza al activo? Devuelve la decisión y el motivo."""
    if not hay_pronostico(resultado["pronosticos"].get(PROVINCIA_OBLIGATORIA)):
        return False, "dejaría a El Oro sin datos"
    if activo is None:
        return True, "no había modelo activo"
    if not hay_pronostico(obligatoria_activa):
        return True, "el activo no tenía pronóstico de El Oro"
    if mejora(resultado["_backtest"], previo):
        return True, "no empeora al activo"
    if (resultado["datosHasta"]["fechaInicio"] > activo["datosHasta"]["fechaInicio"]
            and casi_igual(resultado["_backtest"], previo, TOLERANCIA_DATOS_NUEVOS)):
        return True, "trae datos más recientes y el error sube un 2 % como mucho"
    return False, "no mejora al activo"
