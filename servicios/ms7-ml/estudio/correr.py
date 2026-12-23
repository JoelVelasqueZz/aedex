"""El estudio, en dos fases.

  python -m estudio.correr seleccion --datos /datos   # solo 2023-2024; escribe candidato.json
  python -m estudio.correr final --datos /datos       # abre la prueba final, una sola vez
  python -m estudio.correr control --rezago 8 --datos /datos  # comprueba la receta publicada

Los criterios están escritos aquí antes de ver resultados.
"""
import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

from .comun import (ACTUAL, FINAL_DESDE, HORIZONTES, METODOS_INTERVALO, REFERENCIAS, SELECCION, backtest,
                    cargar, cuantiles, dentro, diferencia_por_bloques, es_brote, mae, mezclar, pesos_de,
                    rmse, sin_futuro, tablas_de)

ALFAS = (1.0, 10.0, 100.0)
# Criterios de «semana fiable» (prueba final, cada horizonte promediado con sus vecinos)
COBERTURA_EL_ORO = (0.70, 0.90)
COBERTURA_PAIS = (0.75, 0.85)
EMPEORA_BROTES = 1.05


def arbol(rezago):
    return {"tipo": "arbol", "receta": {**ACTUAL.dict(), "rezago_oni": rezago}}


def linea(nombre, r):
    print(f"  {nombre:<26} MAE {mae(r):7.2f}  RMSE {rmse(r):7.2f}  n {len(r)}")


def seleccion(args):
    datos, sha = cargar(args.datos)
    desde, hasta = SELECCION
    tablas, oni = tablas_de(datos, hasta)
    sin_futuro(tablas, oni)
    resultados = {"actual": (arbol(12), backtest(tablas, oni, arbol(12), desde, hasta, args.procesos)),
                  "sin_oni": (arbol(None), backtest(tablas, oni, arbol(None), desde, hasta, args.procesos))}
    lineales = [({"tipo": "lineal", "alfa": a}, backtest(tablas, oni, {"tipo": "lineal", "alfa": a}, desde, hasta, args.procesos))
                for a in ALFAS]
    resultados["lineal"] = min(lineales, key=lambda x: mae(x[1]))

    # La mezcla usa el mejor modelo suelto. Sus pesos se ajustan en un año y se miden en el otro
    base = min(resultados, key=lambda k: mae(resultados[k][1]))
    r = resultados[base][1]
    a2023 = r["fecha_objetivo"] < pd.Timestamp("2023-12-31")
    cruzada = pd.concat([mezclar(r[~a2023], pesos_de(r[a2023])), mezclar(r[a2023], pesos_de(r[~a2023]))])
    pesos = pesos_de(r)
    resultados["mezcla"] = ({"tipo": "mezcla", "base": resultados[base][0], "pesos": pesos}, cruzada)

    print(f"SELECCIÓN 2023-2024 (datos {sha[:12]}), horizontes 1 a 16")
    for nombre, (_, x) in resultados.items():
        linea(nombre, x)
    for ref in REFERENCIAS:
        linea(ref, r.assign(modelo=r[ref]))

    elegido = min((k for k in resultados if k != "actual"), key=lambda k: mae(resultados[k][1]))
    candidato, previsto = resultados[elegido]

    # Intervalo: se calibra con 2023 y se mide en 2024; gana el que menos se aleja del 80 %
    def desvio(tabla_r, metodo):
        primero = tabla_r["fecha_objetivo"] < pd.Timestamp("2023-12-31")
        ok = dentro(tabla_r[~primero], cuantiles(tabla_r[primero], metodo), metodo)
        g = tabla_r[~primero].assign(ok=ok)
        return {"global": float(ok.mean()),
                "desvio": float((abs(g.groupby("h")["ok"].mean() - 0.8).mean()
                                 + abs(g.groupby("clave")["ok"].mean() - 0.8).mean()) / 2)}

    intervalos = {m: desvio(previsto, m) for m in METODOS_INTERVALO}
    for m, v in intervalos.items():
        print(f"  intervalo {m:<16} cubre {v['global']:.3f}  desvío medio del 80 % {v['desvio']:.3f}")
    metodo = min(intervalos, key=lambda m: intervalos[m]["desvio"])

    salida = {"datosSha256": sha, "elegido": elegido, "candidato": candidato, "intervalo": metodo,
              "seleccion": {k: {"mae": mae(x), "rmse": rmse(x)} for k, (_, x) in resultados.items()},
              "referencias": {ref: mae(r, ref) for ref in REFERENCIAS}}
    (Path(args.datos) / "candidato.json").write_text(json.dumps(salida, indent=1), encoding="utf-8")
    print(f"CANDIDATO ESCRITO: {elegido}, intervalo {metodo}")


def fiables(r: pd.DataFrame, q: dict, metodo: str, relajado: bool = False) -> tuple[int, list[dict]]:
    """Hasta qué horizonte, sin saltos, se cumplen todos los criterios. `relajado` admite un intervalo
    más ancho de lo debido (cubre de más); no admite que cubra de menos ni que el error supere al de
    una referencia. Se relajó después de ver la prueba final (docs/fase5/ESTUDIO-PRONOSTICO.md)."""
    ok = dentro(r, q, metodo)
    r = r.assign(ok=ok)
    filas, ultimo, sigue = [], 0, True
    for h in HORIZONTES:
        g = r[(r["h"] - h).abs() <= 1]
        oro = g[g["clave"] == "EL_ORO"]
        cumple = {
            "errorPais": mae(g) <= min(mae(g, "base_persistencia"), mae(g, "base_promedio")),
            "errorElOro": mae(oro) <= min(mae(oro, "base_persistencia"), mae(oro, "base_promedio")),
            "coberturaPais": COBERTURA_PAIS[0] <= g["ok"].mean() <= (1 if relajado else COBERTURA_PAIS[1]),
            "coberturaElOro": COBERTURA_EL_ORO[0] <= oro["ok"].mean() <= (1 if relajado else COBERTURA_EL_ORO[1]),
        }
        sigue = sigue and all(cumple.values())
        ultimo = h if sigue else ultimo
        filas.append({"h": h, "cubrePais": float(g["ok"].mean()), "cubreElOro": float(oro["ok"].mean()), **cumple})
    return ultimo, filas


def tablas_de_error(nombre, r, ok, brote):
    print(f"\n== {nombre}: error por horizonte (MAE; país | El Oro) ==")
    print("  h   modelo  repetir  prom.est  año ant. | modelo  repetir  prom.est  año ant. | cubre país  El Oro")
    r = r.assign(ok=ok, brote=brote)
    for h, g in r.groupby("h"):
        oro = g[g["clave"] == "EL_ORO"]
        cols = ["modelo", *REFERENCIAS]
        print(f"  {h:<3}" + "".join(f"{mae(g, c):8.2f}" for c in cols) + "  |" + "".join(f"{mae(oro, c):8.2f}" for c in cols)
              + f" |    {g['ok'].mean():.2f}    {oro['ok'].mean():.2f}")
    print("  por provincia (MAE modelo, repetir, promedio estacional, cobertura):")
    for p, g in r.groupby("clave"):
        print(f"    {p:<18}{mae(g):8.2f}{mae(g, 'base_persistencia'):8.2f}{mae(g, 'base_promedio'):8.2f}   {g['ok'].mean():.2f}")
    for titulo, m in (("brotes (país)", r["brote"]), ("brotes El Oro", r["brote"] & (r["clave"] == "EL_ORO")),
                      ("El Oro SE 9-28/2025", (r["clave"] == "EL_ORO") & r["fecha_objetivo"].between("2025-02-23", "2025-07-12"))):
        g = r[m]
        print(f"  {titulo}: n {len(g)}  MAE modelo {mae(g):.2f}  repetir {mae(g, 'base_persistencia'):.2f}  "
              f"promedio {mae(g, 'base_promedio'):.2f}  sesgo {(g['modelo'] - g['real']).mean():+.1f}  cubre {g['ok'].mean():.2f}")


def final(args):
    carpeta = Path(args.datos)
    abierto = carpeta / "final.json"
    if abierto.exists():
        sys.exit(f"La prueba final ya se abrió: {abierto}")
    elegido = json.loads((carpeta / "candidato.json").read_text(encoding="utf-8"))
    datos, sha = cargar(args.datos)
    if sha != elegido["datosSha256"]:
        sys.exit("Los datos no son los de la selección")
    tablas, oni = tablas_de(datos)
    sin_futuro(tablas, oni)
    hasta = max(t["casos"].last_valid_index() for t in tablas.values() if not t.empty)

    def correr(c, desde, fin):
        if c["tipo"] == "mezcla":
            return mezclar(backtest(tablas, oni, c["base"], desde, fin, args.procesos), c["pesos"])
        return backtest(tablas, oni, c, desde, fin, args.procesos)

    salida = {"datosSha256": sha, "hasta": hasta.date().isoformat(), "elegido": elegido["elegido"]}
    medidos, calibraciones = {}, {}
    # La receta actual conserva su intervalo de siempre (por horizonte); el candidato, el elegido
    for nombre, c, metodo in (("actual", arbol(12), "por_horizonte"),
                              ("candidato", elegido["candidato"], elegido["intervalo"])):
        calibracion = correr(c, *SELECCION)
        calibraciones[nombre] = calibracion
        r = correr(c, FINAL_DESDE, hasta)
        q = cuantiles(calibracion, metodo)
        ok, brote = dentro(r, q, metodo), es_brote(r, tablas)
        tablas_de_error(nombre, r, ok, brote)
        ultimo, filas = fiables(r, q, metodo)
        oro = r["clave"] == "EL_ORO"
        medidos[nombre] = (r, brote)
        salida[nombre] = {"intervalo": metodo, "mae": mae(r), "rmse": rmse(r), "maeElOro": mae(r[oro]),
                          "maeBrotes": mae(r[brote]), "cobertura": float(ok.mean()), "coberturaElOro": float(ok[oro].mean()),
                          "fiableHasta": ultimo, "horizontes": filas}
    (r_a, brote_a), (r_c, _) = medidos["actual"], medidos["candidato"]
    salida["referencias"] = {ref: {"mae": mae(r_a, ref), "maeElOro": mae(r_a[r_a["clave"] == "EL_ORO"], ref)} for ref in REFERENCIAS}
    a, c, s = salida["actual"], salida["candidato"], elegido["seleccion"]
    dif = diferencia_por_bloques(r_c, r_a)
    oro = diferencia_por_bloques(r_c[r_c["clave"] == "EL_ORO"], r_a[r_a["clave"] == "EL_ORO"])
    criterios = {
        "mejorQueActualEnSeleccion": s[elegido["elegido"]]["mae"] < s["actual"]["mae"],
        "mejorQueReferenciasEnSeleccion": s[elegido["elegido"]]["mae"] < min(elegido["referencias"][k] for k in ("base_persistencia", "base_promedio")),
        "mejorQueActualEnFinal": c["mae"] < a["mae"],
        "mejorQueReferenciasEnFinal": c["mae"] < min(salida["referencias"][k]["mae"] for k in ("base_persistencia", "base_promedio")),
        "ventajaNoIncluyeCero": dif[2] < 0,
        "noEmpeoraElOro": c["maeElOro"] <= a["maeElOro"],
        "noEmpeoraBrotes": c["maeBrotes"] <= a["maeBrotes"] * EMPEORA_BROTES,
    }
    salida["diferenciaPais"], salida["diferenciaElOro"] = dif, oro
    salida["criterios"], salida["mejoraConsistente"] = criterios, all(criterios.values())
    salida["intervaloAlternativo"] = {}
    for m in METODOS_INTERVALO:  # informativo: cómo habría cubierto cada intervalo con la receta actual
        ok = dentro(r_a, cuantiles(calibraciones["actual"], m), m)
        salida["intervaloAlternativo"][m] = {"pais": float(ok.mean()), "elOro": float(ok[r_a["clave"] == "EL_ORO"].mean()),
                                             "brotes": float(ok[brote_a].mean()),
                                             "provinciaMin": float(r_a.assign(ok=ok).groupby("clave")["ok"].mean().min())}
    abierto.write_text(json.dumps(salida, indent=1, default=lambda x: bool(x) if isinstance(x, np.bool_) else float(x)), encoding="utf-8")
    print("\n== Resumen ==")
    for n in ("actual", "candidato"):
        v = salida[n]
        print(f"  {n:<10} MAE {v['mae']:.2f}  RMSE {v['rmse']:.2f}  El Oro {v['maeElOro']:.2f}  brotes {v['maeBrotes']:.2f}  "
              f"cubre {v['cobertura']:.2f}/{v['coberturaElOro']:.2f}  fiable hasta h={v['fiableHasta']}")
    for ref, v in salida["referencias"].items():
        print(f"  {ref:<18} MAE {v['mae']:.2f}  El Oro {v['maeElOro']:.2f}")
    print(f"  candidato - actual, país {dif[0]:+.2f} [{dif[1]:+.2f}, {dif[2]:+.2f}]   El Oro {oro[0]:+.2f} [{oro[1]:+.2f}, {oro[2]:+.2f}]")
    print("  criterios:", criterios)
    print("  MEJORA CONSISTENTE:", salida["mejoraConsistente"])
    print("  intervalos (receta actual):", salida["intervaloAlternativo"])


def control(args):
    """Mide una receta concreta en el periodo final, con los dos criterios. No sirve para elegir:
    es para comprobar que la receta publicada cumple lo que se aprobó."""
    datos, sha = cargar(args.datos)
    tablas, oni = tablas_de(datos)
    sin_futuro(tablas, oni)
    hasta = max(t["casos"].last_valid_index() for t in tablas.values() if not t.empty)
    c = arbol(args.rezago)
    q = cuantiles(backtest(tablas, oni, c, *SELECCION, args.procesos), "por_horizonte")
    r = backtest(tablas, oni, c, FINAL_DESDE, hasta, args.procesos)
    ok = dentro(r, q, "por_horizonte")
    oro = r["clave"] == "EL_ORO"
    print(f"CONTROL global-cambio-oni{args.rezago} (datos {sha[:12]}): MAE {mae(r):.2f}  El Oro {mae(r[oro]):.2f}  "
          f"cubre {ok.mean():.2f}/{ok[oro].mean():.2f}")
    for nombre, relajado in (("estricto", False), ("relajado", True)):
        ultimo, filas = fiables(r, q, "por_horizonte", relajado)
        falla = filas[ultimo] if ultimo < len(filas) else None
        print(f"  {nombre}: fiable hasta h={ultimo}; en h={ultimo + 1} falla "
              f"{[k for k in falla if k.startswith(('error', 'cobertura')) and not falla[k]] if falla else []}")
    for f in fiables(r, q, "por_horizonte")[1]:
        g = r[(r["h"] - f["h"]).abs() <= 1]
        o = g[g["clave"] == "EL_ORO"]
        print(f"  h={f['h']:<3}El Oro {mae(o):6.2f} / repetir {mae(o, 'base_persistencia'):6.2f} / promedio "
              f"{mae(o, 'base_promedio'):6.2f}   cubre El Oro {f['cubreElOro']:.3f}  país {f['cubrePais']:.3f}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("fase", choices=("seleccion", "final", "control"))
    ap.add_argument("--rezago", type=int, default=12)
    ap.add_argument("--datos", required=True)
    ap.add_argument("--procesos", type=int, default=12)
    a = ap.parse_args()
    {"seleccion": seleccion, "final": final, "control": control}[a.fase](a)
