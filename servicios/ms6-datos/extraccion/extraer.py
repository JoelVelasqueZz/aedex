"""Extrae los casos semanales de dengue por provincia de la gaceta ETV del MSP.

Los gráficos históricos de la gaceta son vectoriales (una línea por año), así que
cada vértice es un dato: la semana sale de la posición horizontal y los casos de
la altura, calibrada con las etiquetas impresas del último año. Lo que no pasa la
validación se marca REVISION_MANUAL; nunca se rellena.

Uso (dentro del contenedor):
  python extraer.py gaceta.pdf --url URL --salida /salida
"""

import argparse
import csv
import hashlib
import re
import statistics
import sys
import unicodedata
from pathlib import Path

import pdfplumber

# Color de línea de cada año en los gráficos de la gaceta SE48/2026
COLORES = {
    (0.784, 0.322, 0.0): 2026,
    (0.784, 0.816, 0.851): 2025,
    (0.804, 0.8, 0.365): 2024,
    (0.639, 0.675, 0.725): 2023,
    (0.843, 0.808, 0.624): 2022,
    (0.635, 0.808, 0.667): 2021,
}
ANIO_ETIQUETADO = 2026
# Solo estos tramos van al CSV curado; antes manda OBSALUD
DESDE = (2025, 37)
# Semanas finales de la gaceta que aún se revisan al alza
SEMANAS_PRELIMINARES = 4
# Máxima diferencia relativa entre la suma extraída y el total impreso
TOLERANCIA = 0.02
MIN_ACIERTOS = 8
MIN_PROPORCION = 0.6

PAGINAS_GRAFICOS = (2, 3, 4)  # índices base 0


def sin_tildes(texto):
    return "".join(c for c in unicodedata.normalize("NFD", texto) if unicodedata.category(c) != "Mn")


def anio_de(color):
    if not color or len(color) != 3:
        return None
    for ref, anio in COLORES.items():
        if all(abs(a - b) < 0.006 for a, b in zip(color, ref)):
            return anio
    return None


def cajas_de_graficos(pagina):
    """Devuelve (provincia, x0, top, x1, bottom) por cada gráfico de la página.

    El recorte es el marco dibujado bajo cada título: dos gráficos pueden ir en paralelo.
    """
    marcos = [(l["top"], l["x0"], l["x1"]) for l in pagina.lines
              if l["x1"] - l["x0"] > 250 and abs(l["bottom"] - l["top"]) < 1]
    cajas = []
    for titulo in pagina.search(r"Casos de [Dd]engue en [^,]+,"):
        nombre = sin_tildes(titulo["text"])[len("Casos de dengue en "):-1].upper().strip()
        if nombre.startswith("SANTO DOMINGO"):
            nombre = "SANTO DOMINGO DE LOS TSACHILAS"
        candidatos = [m for m in marcos if -2 < m[0] - titulo["top"] < 45]
        if not candidatos:
            continue
        top, x0, x1 = min(candidatos, key=lambda m: (abs(m[1] - titulo["x0"]), m[0]))
        debajo = [m[0] for m in marcos if abs(m[1] - x0) < 4 and abs(m[2] - x1) < 4 and m[0] > top + 100]
        bottom = min(debajo) if debajo else min(pagina.height, top + 300)
        cajas.append((nombre, x0 - 2, top - 2, x1 + 2, min(pagina.height, bottom + 10)))
    return cajas


def anios_del_trazo(c):
    """(año de la línea, año del punto relleno) según el color; None si no aplica."""
    linea = anio_de(c.get("stroking_color")) if c.get("stroke") else None
    relleno = anio_de(c.get("non_stroking_color")) if c.get("fill") else None
    return linea, relleno


def puntos_de(pagina, caja):
    """({anio: {x_redondeada: (x, y)}}, pasos, origen, choques).

    Algunos gráficos incluyen años anteriores a 2021 pintados del mismo color que el último año.
    Se dibujan antes que los de 2021-2025; el último año va al final, así que de su color solo
    vale lo dibujado después. Un gráfico sin años antiguos puede dibujarlo antes: ahí vale todo.
    `choques` son años con dos valores distintos en la misma semana.

    El origen (semana 1) y el paso salen solo de las líneas: hay adornos sueltos del mismo
    color fuera del eje. Un punto suelto se acepta si cae en una semana exacta."""
    _, x0, top, x1, bottom = caja
    puntos, pasos, sueltos, origen, choques = {}, [], [], [], set()
    trazos = [c for c in pagina.curves
              if x0 <= c["x0"] and c["x1"] <= x1 and top < c["top"] and c["bottom"] < bottom]
    corte = max((i for i, c in enumerate(trazos)
                 if anios_del_trazo(c)[0] not in (None, ANIO_ETIQUETADO) and c["x1"] - c["x0"] > 3), default=-1)
    final = any(anios_del_trazo(c)[0] == ANIO_ETIQUETADO and c["x1"] - c["x0"] > 3 for c in trazos[corte + 1:])
    antiguos = any(c.get("stroke") and c["x1"] - c["x0"] > 3 and not anio_de(c.get("stroking_color"))
                   for c in trazos)
    if not final and not antiguos:
        corte = -1
    for i, c in enumerate(trazos):
        linea, relleno = anios_del_trazo(c)
        ancho, alto = c["x1"] - c["x0"], c["bottom"] - c["top"]
        if i < corte and ANIO_ETIQUETADO in (linea, relleno):
            # Año antiguo con el color repetido: solo sirve para ubicar el eje
            if linea and ancho > 3:
                origen += [x for x, _ in c["pts"]]
            continue
        if relleno and ancho < 9 and alto < 9:
            x, y = (c["x0"] + c["x1"]) / 2, (c["top"] + c["bottom"]) / 2
            sueltos.append((relleno, x, y))
        elif linea and ancho > 3:
            vertices = c["pts"]
            pasos += [b[0] - a[0] for a, b in zip(vertices, vertices[1:]) if b[0] - a[0] > 2]
            origen += [x for x, _ in vertices]
            for x, y in vertices:
                previo = puntos.setdefault(linea, {}).get(round(x))
                if previo and abs(previo[1] - y) > 1:
                    choques.add(linea)
                puntos[linea][round(x)] = (x, y)
    if pasos:
        paso, x_inicial = statistics.median(pasos), min(origen)
        for anio, x, y in sueltos:
            semanas = (x - x_inicial) / paso
            if -0.1 < semanas < 52.1 and abs(semanas - round(semanas)) < 0.1:
                puntos.setdefault(anio, {}).setdefault(round(x), (x, y))
    return puntos, pasos, min(origen, default=0), choques


def etiquetas_de(pagina, caja):
    _, x0, top, x1, bottom = caja
    recorte = pagina.crop((max(0, x0), top, min(pagina.width, x1), min(pagina.height, bottom)))
    for w in recorte.extract_words(x_tolerance=0.8, extra_attrs=["size"]):
        if re.fullmatch(r"\d{1,3}(\.\d{3})?", w["text"]):
            yield (w["x0"] + w["x1"]) / 2, (w["top"] + w["bottom"]) / 2, int(w["text"].replace(".", ""))


def calibrar(puntos, etiquetas, paso):
    """Ajuste robusto (Theil-Sen) casos = k * (y0 - y). Devuelve (k, y0, aciertos, total)."""
    pares = []
    for ex, ey, valor in etiquetas:
        # La etiqueta puede quedar a un lado del punto, sobre todo en los gráficos anchos
        cercanos = [(abs(ey - y) + abs(ex - x), y) for x, y in puntos.values()
                    if abs(x - ex) < 0.48 * paso and abs(ey - y) < 16]
        if cercanos:
            pares.append((min(cercanos)[1], valor))
    if len(pares) < 4:
        return None
    pendientes = [
        (v2 - v1) / (y1 - y2)
        for i, (y1, v1) in enumerate(pares)
        for (y2, v2) in pares[i + 1:]
        if abs(y1 - y2) > 1.5
    ]
    if not pendientes:
        return None
    k = statistics.median(pendientes)
    y0 = statistics.median(y + v / k for y, v in pares)
    aciertos = sum(1 for y, v in pares if abs(k * (y0 - y) - v) <= max(2.0, 0.03 * v))
    return k, y0, aciertos, len(pares)


def extraer(ruta, semana_gaceta):
    series, avisos = {}, []
    with pdfplumber.open(ruta) as pdf:
        for indice in PAGINAS_GRAFICOS:
            pagina = pdf.pages[indice]
            for caja in cajas_de_graficos(pagina):
                nombre = caja[0]
                puntos, pasos, inicio, choques = puntos_de(pagina, caja)
                if ANIO_ETIQUETADO not in puntos or not pasos:
                    avisos.append(f"{nombre}: no se encontró la línea de {ANIO_ETIQUETADO}")
                    continue
                paso = statistics.median(pasos)
                ajuste = calibrar(puntos[ANIO_ETIQUETADO], list(etiquetas_de(pagina, caja)), paso)
                if not ajuste:
                    avisos.append(f"{nombre}: sin etiquetas suficientes para calibrar")
                    continue
                k, y0, aciertos, total = ajuste
                semanas = {}
                for anio, serie in puntos.items():
                    for x, y in serie.values():
                        semana = round((x - inicio) / paso) + 1
                        if anio == ANIO_ETIQUETADO and semana > semana_gaceta:
                            avisos.append(f"{nombre}: punto de {anio} posterior a la SE{semana_gaceta} (semana {semana}), descartado")
                        elif 1 <= semana <= 53:
                            semanas[(anio, semana)] = max(0, round(k * (y0 - y)))
                        else:
                            avisos.append(f"{nombre}: punto fuera de rango (semana {semana}, {anio})")
                series[nombre] = {
                    "semanas": semanas,
                    "choques": choques,
                    "calibracion_aciertos": aciertos,
                    "calibracion_total": total,
                }
    return series, avisos


def totales_nacionales_impresos(ruta):
    """Totales por año tal como los imprime la tabla 1 de la gaceta."""
    with pdfplumber.open(ruta) as pdf:
        texto = sin_tildes(pdf.pages[0].extract_text() or "")
    anios, totales = [], {}
    for linea in texto.split("\n"):
        if not anios and re.search(r"2021\D+2022\D+2023\D+2024\D+2025\D+2026", linea):
            anios = [int(a) for a in re.findall(r"20[12]\d", linea)]
        elif anios and linea.strip().startswith("Dengue "):
            valores = [int(v.replace(".", "").replace(" ", "")) for v in re.findall(r"\d{1,3}(?:[. ]\d{3})+|\d+", linea)]
            if len(valores) == len(anios):
                totales = dict(zip(anios, valores))
            break
    return totales


def validar(series, totales):
    """Comprobaciones por provincia y año. Devuelve (problemas por (provincia, anio), informe)."""
    malos, informe = {}, []
    provincias = list(series)
    for p, s in series.items():
        # La recta tiene dos parámetros: con muchas etiquetas que la cumplen es fiable; las que no,
        # son etiquetas superpuestas que se emparejaron con el punto vecino
        aciertos, total = s["calibracion_aciertos"], s["calibracion_total"]
        if aciertos < MIN_ACIERTOS or aciertos < MIN_PROPORCION * total:
            for anio in COLORES.values():
                malos[(p, anio)] = f"calibración dudosa ({s['calibracion_aciertos']}/{s['calibracion_total']})"
        informe.append(f"| {p} | {s['calibracion_aciertos']}/{s['calibracion_total']} |")

    for p, s in series.items():
        for anio in s.get("choques", ()):
            malos[(p, anio)] = "dos líneas del mismo color dan valores distintos"

    resumen = []
    for anio in sorted(set(COLORES.values())):
        suma = sum(v for p in provincias for (a, _), v in series[p]["semanas"].items() if a == anio)
        impreso = totales.get(anio)
        dif = None if not impreso else (suma - impreso) / impreso
        ok = dif is not None and abs(dif) <= TOLERANCIA
        resumen.append((anio, suma, impreso, dif, ok))
    return malos, informe, resumen


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("pdf")
    ap.add_argument("--url", required=True)
    ap.add_argument("--semana", type=int, required=True, help="semana epidemiológica de la gaceta")
    ap.add_argument("--salida", default="/salida")
    a = ap.parse_args()

    series, avisos = extraer(a.pdf, a.semana)
    totales = totales_nacionales_impresos(a.pdf)
    malos, calibraciones, resumen = validar(series, totales)
    sha = hashlib.sha256(Path(a.pdf).read_bytes()).hexdigest()

    anio_fin = ANIO_ETIQUETADO
    semana_fin = a.semana
    anios_ok = {r[0] for r in resumen if r[4]}

    salida = Path(a.salida)
    salida.mkdir(parents=True, exist_ok=True)
    filas = []
    for provincia in sorted(series):
        for (anio, semana), casos in sorted(series[provincia]["semanas"].items()):
            estado, nota = "OK", ""
            if (provincia, anio) in malos:
                estado, nota = "REVISION_MANUAL", malos[(provincia, anio)]
            elif anio not in anios_ok:
                estado, nota = "REVISION_MANUAL", "la suma provincial del año no cuadra con el total impreso"
            elif anio == anio_fin and semana > semana_fin - SEMANAS_PRELIMINARES:
                estado = "PRELIMINAR"
            filas.append([provincia, anio, semana, casos, estado, nota])

    with open(salida / "gacetas_msp.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["provincia", "anio", "semana", "casos", "estado", "nota"])
        w.writerows(r for r in filas if (r[1], r[2]) >= DESDE)

    # Historia completa del gráfico, solo para comparar con OBSALUD
    with open(salida / "gacetas_historico_comparacion.csv", "w", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        w.writerow(["provincia", "anio", "semana", "casos", "estado", "nota"])
        w.writerows(filas)

    with open(salida / "gacetas_revision.md", "w", encoding="utf-8") as f:
        f.write("# Validación de la extracción de gacetas\n\n")
        f.write(f"Fuente: {a.url}\n\nSHA-256 del PDF: `{sha}`\n\n")
        f.write("| Año | Suma de provincias | Total impreso | Diferencia | Pasa |\n|---|---|---|---|---|\n")
        for anio, suma, imp, dif, ok in resumen:
            f.write(f"| {anio} | {suma} | {imp if imp else 's/d'} | {'s/d' if dif is None else f'{dif:+.2%}'} | {'sí' if ok else 'NO'} |\n")
        f.write(f"\nTolerancia: ±{TOLERANCIA:.0%}. Las últimas {SEMANAS_PRELIMINARES} semanas de {anio_fin} "
                f"(hasta SE{semana_fin}) quedan `PRELIMINAR`.\n\n## Calibración (etiquetas que coinciden)\n\n")
        f.write("| Gráfico | Aciertos |\n|---|---|\n" + "\n".join(calibraciones) + "\n")
        f.write("\n## Avisos\n\n" + ("\n".join(f"- {x}" for x in avisos) or "Ninguno.") + "\n")

    revisar = sum(1 for r in filas if r[4] == "REVISION_MANUAL" and (r[1], r[2]) >= DESDE)
    print(f"gráficos={len(series)} filas={len(filas)} revisión_en_csv={revisar} avisos={len(avisos)}")
    return 0 if series else 1


if __name__ == "__main__":
    sys.exit(main())
