# Fase 5: fuentes de datos, licencias y límites

Todos los datos son **reales, públicos y agregados** (provincia o cantón por semana). No se
guarda ni se lee ningún dato personal (LOPDP). Los valores que faltan quedan como faltantes;
no se rellenan ni se simulan.

Comprobado con descargas reales el 19/12/2026. La configuración vigente está en
`servicios/ms6-datos/config/fuentes.yaml`.

## Fuentes que se usan

| Fuente | Qué aporta | Licencia | Atribución |
|---|---|---|---|
| [OpenDengue V1.4](https://opendengue.org) | Casos semanales nacionales 2014–2025; provinciales solo en 2013 y 2018–2020, con huecos | El sitio web dice CC BY 4.0; el registro de figshare no declara licencia | Datos de OpenDengue (Clarke et al. 2024) |
| [Base del MSP obtenida por OBSALUD](https://doi.org/10.5281/zenodo.24751583) | Casos por provincia y cantón, SE 1/2021 a SE 36/2025 | CC BY 4.0 en Zenodo. La página de OBSALUD no declara licencia; solo pide citar | MSP del Ecuador, obtenida y publicada por OBSALUD |
| [Gacetas vectoriales del MSP](https://www.salud.gob.ec/gacetas-vectoriales/) (SE 49/2026) | Casos por provincia, SE 37/2025 a SE 49/2026 | Información pública; sin licencia explícita | MSP del Ecuador |
| [Open-Meteo, archivo histórico](https://open-meteo.com/) | Lluvia, temperatura y humedad en la capital de cada provincia desde 2012 | CC BY 4.0 | [Weather data by Open-Meteo.com](https://open-meteo.com/) |
| [NOAA CPC, índice ONI](https://www.cpc.ncep.noaa.gov/data/indices/) | El Niño, mensual desde 1950 | Dominio público (Gobierno de EE. UU.) | NOAA Climate Prediction Center |

Citas:

- Clarke J, Lim A, Gupte P, Pigott DM, van Panhuis WG, Brady OJ. A global dataset of publicly available dengue case count data. *Sci Data* 2024;11:296. doi:10.1038/s41597-024-03120-7. Datos: doi:10.6084/m9.figshare.24259573.
- OBSALUD. Base de datos del MSP sobre dengue, 2021–2025. doi:10.5281/zenodo.24751583.
- Zippenfenig P. Open-Meteo.com Weather API. doi:10.5281/ZENODO.7970649. Hersbach H *et al.* (2023). ERA5. doi:10.24381/cds.adbb2d47.

Población por provincia (para las tasas): año 2026 de las
[Estimaciones y Proyecciones de Población, revisión 2024, del INEC](https://www.ecuadorencifras.gob.ec/proyecciones-poblacionales/)
(tabla 2.3, `Tabulados_Estimacion_Proyeccion_v2.xlsx`, sha256
`35dba440e116cad9e606d58960c1c27affc690392f6a29eacf651309bc5e01cd`, descargado el 19/12/2026).
Total: 18 243 816. La misma población se usa para todos los años de la serie.

**No se usa** OPS PLISA: solo da cifras nacionales, redundantes con OpenDengue, y su licencia
es CC BY-NC.

## Límites cantonales (OpenStreetMap)

Los usa tag-service como zonas de respaldo; no intervienen en las series de casos ni de clima.

- **Fuente y licencia:** © colaboradores de OpenStreetMap, [ODbL 1.0](https://www.openstreetmap.org/copyright). El archivo derivado, `servicios/ms2-etiquetas/src/cantones/limites.ts`, conserva esa licencia y el id de cada relación.
- **Descarga:** 22/12/2026, una petición a `nominatim.openstreetmap.org/lookup` con las 14 relaciones (378 962 bytes, sha256 `b692992a59a8aec9bd4b84e844d7a83fccf594270a4f295a9a79ac10ef115690`).
- **Comprobado con PostGIS:** los 14 polígonos son válidos, no se solapan y no dejan huecos entre ellos. Ninguno se corrigió a mano. Santa Rosa incluye el archipiélago de Jambelí.
- **Simplificación:** tolerancia de 0,0002°, tramo a tramo, para que los vecinos sigan encajando. De unos 15 000 puntos a 6 237; desviación máxima de unos 23 m.
- **Límite que hay que declarar:** **no son los límites oficiales**. Cerca de un borde, el cantón asignado puede ser el vecino.

## Qué se versiona

En el repositorio solo está el CSV extraído de la gaceta (`servicios/ms6-datos/datos/`).
OBSALUD, OpenDengue, Open-Meteo y ONI se descargan en la ingesta, con el sha256 fijado donde la
fuente tiene versión, y quedan en el volumen `datos-cache`.

## La gaceta: cómo se extrae y se valida

Los gráficos semanales por provincia de la gaceta son líneas vectoriales, una por año, así que
los valores se recuperan por coordenadas (`servicios/ms6-datos/extraccion/extraer.py`). El eje
se calibra con las etiquetas impresas de 2026.

- Validación: la suma anual de las provincias frente al total nacional impreso, tolerancia ±2 %.
  2021: −1,28 %; 2022: −0,37 %; 2023: −0,31 %; 2024: −0,07 %; 2025: −0,19 %; 2026: −0,11 %.
- **Color repetido:** algunos gráficos incluyen años antiguos (hasta 2020) con el mismo naranja
  que 2026. Se descartan por el orden de dibujo; la primera versión del extractor los mezclaba
  y daba semanas posteriores a la SE 48.
- Filas en `REVISION_MANUAL`: ninguna.
- Las semanas 45 a 48 de 2026 son `PRELIMINAR`.
- **Carchi y Tungurahua no tienen gráfico**: sin datos después de SE 36/2025. Por lo mismo, el
  total nacional que se calcula desde la gaceta no las incluye.
- Una semana sin punto en el gráfico queda sin fila.

## Empalme entre fuentes

Cuando dos fuentes cubren la misma semana vale, en orden: gaceta, OBSALUD, OpenDengue.

| Tramo | Fuente de la serie provincial | Tipo de semana declarado |
|---|---|---|
| 2013 y 2018–2020 (con huecos) | OpenDengue | no lo declara |
| SE 1/2021 a SE 36/2025 | OBSALUD | notificación |
| SE 37/2025 a SE 49/2026 | Gacetas | inicio de síntomas |

Comparación de totales nacionales (gaceta SE 48/2026 frente a OBSALUD):

| Año | Gaceta | OBSALUD | Diferencia media por semana |
|---|---|---|---|
| 2022 | 16 366 | 16 427 | 0,1 |
| 2023 | 28 150 | 28 239 | 0,2 |
| 2024 | 61 768 | 61 811 | 0,4 |
| 2025, SE 1–36 | 33 710 | 33 460 | 0,8 |

- En teoría las dos fuentes fechan distinto (inicio de síntomas frente a notificación); en la
  práctica coinciden casi exactamente. El Oro es idéntico en 2021–2024 (2025: OBSALUD 2002, gaceta 2004).
- Por provincia, la diferencia media es de 0,5 casos o menos, salvo Bolívar (3,73), Chimborazo
  (1,84) e Imbabura (1,45).

### 2021: decisión

OBSALUD suma **20 680** casos en 2021. El total nacional que el propio MSP imprime cambió:

| Gaceta | Total 2021 que imprime |
|---|---|
| SE 36/2025 a SE 04/2026 | 20 689 |
| SE 05/2026 a SE 08/2026 | 14 718 |
| SE 10/2026 a SE 48/2026 | 10 639 |

(16 545, en la columna contigua, es 2020.) Se comprobó que la diferencia **no** se explica por:

- Evento: A91 es el 12 % de 2021 y el 13 % de 2022, año que sí cuadra.
- Filas repetidas: 2021 tiene 585 filas idénticas y 2022 tiene 505 cuadrando exacto.
- Confirmación: la base de OBSALUD marca 2 157 casos confirmados por laboratorio, mucho menos
  que 10 639.

La diferencia se concentra por provincia: El Oro (712), Cotopaxi (142) y Esmeraldas (1 591)
coinciden exactamente, mientras Manabí pasa de 3 237 a 502 y Pastaza de 688 a 4. Las gacetas no
explican la revisión. **Con los datos públicos no se puede saber cuál es la correcta.**

**Decisión:** 2021 **se excluye del entrenamiento y de las métricas** del modelo (ni como
objetivo ni como rezago) y **no se corrige**: en la base queda lo que publica cada fuente. La
ficha del modelo muestra además las métricas incluyéndolo, como análisis de sensibilidad.

## Comprobación de la variación anual (19/12/2026)

«Situación actual» compara las 4 últimas semanas confirmadas (SE 41 a 44) de 2026 y 2025: 6 438
casos frente a 973 (+561,7 %). Las cifras semanales se leen de los gráficos de la gaceta
SE 48/2026 (son derivadas, no una tabla impresa). Se contrastaron con el acumulado nacional que
imprime cada gaceta semanal; la diferencia entre dos gacetas seguidas es lo que sumó esa semana,
incluidas correcciones de semanas anteriores.

| SE | 2025 gaceta impresa | 2025 gráfico | 2026 gaceta impresa | 2026 gráfico |
|---|---|---|---|---|
| 41 | 205 | 223 | s/d | 1 617 |
| 42 | 297 | 256 | 1 703 | 1 608 |
| 43 | 264 | 257 | 1 634 | 1 734 |
| 44 | 234 | 237 | 1 457 | 1 479 |
| 45 (preliminar en 2026) | 199 | 178 | 1 981 | 1 915 |
| 46 (preliminar) | 212 | 218 | 1 839 | 1 802 |
| 47 (preliminar) | 249 | 241 | 1 873 | 1 778 |
| 48 (preliminar) | 308 | 284 | 2 229 | 1 728 |

- **973 está completo:** las gacetas de 2025 suman 1 000 en SE 41–44 (34 755 a 35 755), un 3 % más.
- La SE 40/2026 repite las cifras de la SE 39, por eso falta la SE 41. En SE 40–44 la diferencia
  impresa es 7 834 (38 607 a 46 441) y la del gráfico 7 975.
- Las dos series usan la misma regla (fuente VIEPI, fecha de inicio de síntomas, domicilio), así que
  la comparación es de igual con igual. El aumento es real en lo publicado.
- En SE 45–48 las gacetas suman 968 (2025) y 7 922 (2026). La tarjeta no las usa para la variación.

## Supuesto: semana sin filas

- **OBSALUD:** una provincia sin filas en una semana cubierta por la base cuenta como **0 casos**,
  porque la base es la lista de notificaciones de su periodo. Es un supuesto, no un dato.
- **Resto de fuentes:** una semana sin fila es **dato faltante**, nunca cero.

## Límites que hay que declarar

- Casos notificados: hay subregistro y retraso de notificación.
- En OBSALUD el lugar es el del establecimiento que notifica, no el domicilio.
- OBSALUD usa su propio calendario y tiene una semana 53 en 2021.
- El clima es el de la capital de la provincia, no un promedio de su territorio.
