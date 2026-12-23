# Ficha del modelo: pronóstico semanal de dengue por provincia

**No es un diagnóstico clínico.** Estima cuántos casos se notificarán en una provincia; no dice
nada sobre ninguna persona. Cifras del entrenamiento del 23/12/2026 (versión `20261223T223124901161`) con datos hasta la
SE 49/2026; las vigentes están en `GET /api/ml/modelo`.

## Qué es

- Gradient Boosting (`HistGradientBoostingRegressor`), **un modelo para todas las provincias**, con
  la provincia como categoría. Un modelo por semana de horizonte (1 a 10).
- Predice el **cambio** de log(1 + casos) respecto de la última semana confirmada.
- Variables: casos de las 4 últimas semanas, la misma semana del año anterior, lluvia acumulada,
  temperatura y humedad (actuales y de 4 semanas antes), época del año, ONI de 8 semanas antes y
  provincia. Ninguna usa datos posteriores a la semana de origen (hay una prueba).
- Semilla fija (42). Cada entrenamiento es una versión; Cuándo reemplaza a la activa, en
  [Activación](#activación-y-vuelta-atrás).

## Datos

- Casos: la serie de `datos-service` (gaceta, OBSALUD, OpenDengue en ese orden). Fuentes,
  licencias y empalme en [FUENTES.md](../../docs/fase5/FUENTES.md).
- **2021 excluido** (ni objetivo ni rezago): el MSP publicó tres totales distintos para ese año
  (20 689, 14 718 y 10 639) y no se puede saber cuál es el correcto.
- **Las semanas preliminares (SE 46 a 49/2026) no se usan** como verdad ni como entrada.
- Una semana sin filas en OBSALUD cuenta como 0; en las demás fuentes es dato faltante.
- No hay filas `DERIVADO_TASA`: el hueco de 2025 se cubrió con la gaceta.
- La población (INEC) no es variable del modelo; solo se usa en las tasas del nivel de riesgo.

## Hasta qué semana llega, y con qué criterio

El pronóstico parte de la última semana **confirmada** (hoy la SE 45/2026) y llega a **10 semanas**:
la **SE 3/2027 (17 a 23 de enero)**. Las distancias 8 a 10 (SE 1 a 3 de 2027) se marcan **«menos
seguras»** en el panel y en la app.

**El criterio se relajó después de ver los resultados.** Queda escrito para que nadie lo lea como una
validación independiente.

- **Criterio fijado antes de mirar.** Una distancia es fiable si, en la prueba final y promediada con
  sus vecinas: el error no supera al de repetir la última semana ni al del promedio de la época (en El
  Oro y en el país), y el intervalo del 80 % cubre entre 70 % y 90 % en El Oro y entre 75 % y 85 % en
  el país. Se llega hasta la última que cumpla sin saltos.
- **Qué dio.** Con la receta publicada (`oni8`) llega a la distancia 8 (SE 1/2027). Con la anterior
  (`oni12`), la del estudio, a la 7 (SE 52/2026).
- **Qué se relajó.** Solo el techo de la cobertura: se admite un intervalo que cubra **más** de lo
  debido. Sigue exigiéndose que no cubra de menos y que el error no supere al de ninguna referencia.
  Así, `oni8` cumple hasta la distancia 11 y se publica hasta la 10.
- **Por qué.** La defensa del proyecto es en la SE 3/2027 y el criterio estricto no llegaba. En las
  distancias 9 y 10 lo único que fallaba era que el intervalo de El Oro cubría 90,1 % y 91,8 %: es
  más ancho de lo necesario, un fallo que no hace parecer el pronóstico más seguro de lo que es. Lo
  aprobó el responsable del proyecto el 23/12/2026.
- **Lo que no cambia.** Más allá de la distancia 11, en El Oro el promedio de la época acierta más que
  el modelo. **Febrero de 2027 no es fiable** con estos datos y no se publica.
- **El margen es estrecho.** En El Oro, a 10 semanas, el modelo falla 17,2 casos de media y el promedio
  de la época 18,2.

Las 10 distancias se cuentan desde la última semana confirmada: al cargar gacetas más nuevas, la
última semana publicada avanza con ellas.

## Cómo se valida

Origen móvil con ventana creciente, reentrenando cada 13 semanas; nunca partición aleatoria.
La receta se **elige** con las semanas de 2024 y se **mide** con las de 2025 a SE 45/2026. El
[estudio](../../docs/fase5/ESTUDIO-PRONOSTICO.md) compara además con un periodo de selección más
largo (2023–2024), el promedio de la época, los brotes y la cobertura del intervalo.

## Resultados (2025 a SE 45/2026, horizontes 1 a 10, 20 367 predicciones, casos por semana)

| Método | MAE | RMSE |
|---|---|---|
| Modelo | **15,66** | 35,44 |
| Repetir la última semana confirmada | 16,49 | **33,91** |
| Estacional ingenua (misma semana del año anterior) | 38,37 | 73,13 |

**Léase así:** el modelo reduce un 59 % el error de la línea base estacional, pero solo un 5 % el de
repetir la última semana, y en RMSE (que castiga los fallos grandes) repetir es mejor.

| Horizonte (semanas) | Modelo MAE / RMSE | Estacional | Repetir |
|---|---|---|---|
| 1 | 9,04 / 17,56 | 38,13 / 72,83 | 9,27 / 17,62 |
| 2 | 10,35 / 20,05 | 38,19 / 72,91 | 10,66 / 20,05 |
| 3 | 12,04 / 24,68 | 38,32 / 73,04 | 12,66 / 24,74 |
| 4 | 13,68 / 28,90 | 38,36 / 73,11 | 14,09 / 28,20 |
| 5 | 15,20 / 33,03 | 38,49 / 73,25 | 15,84 / 31,71 |
| 6 | 16,62 / 36,43 | 38,43 / 73,22 | 17,47 / 34,63 |
| 7 | 17,96 / 39,21 | 38,49 / 73,29 | 18,97 / 37,54 |
| 8 | 19,10 / 42,72 | 38,48 / 73,28 | 20,45 / 40,69 |
| 9 | 20,89 / 46,92 | 38,48 / 73,26 | 22,07 / 43,98 |
| 10 | 21,84 / 49,43 | 38,36 / 73,16 | 23,55 / 46,86 |

Hoy, los horizontes 1 a 4 (SE 46 a 49) ya tienen cifra preliminar publicada; lo que queda por delante
son los horizontes **5 a 10**. En El Oro el modelo gana a repetir en los 10 horizontes (a 5 semanas:
MAE 12,86 frente a 14,77; a 10: 16,69 frente a 22,87).

### Por provincia (MAE, todos los horizontes)

| Provincia | Modelo | RMSE modelo | Estacional | Repetir | Pronóstico |
|---|---|---|---|---|---|
| El Oro | 13,64 | 19,87 | 57,54 | 17,03 | sí |
| Azuay | 7,59 | 11,54 | 12,15 | **5,96** | sí |
| Bolívar | 4,95 | 7,19 | 8,63 | 5,26 | sí |
| Cañar | 5,73 | 9,21 | 12,62 | **5,67** | sí |
| Carchi | 0,78 | 1,48 | 0,75 | 1,02 | **no**: sin datos en 2026 |
| Chimborazo | 3,73 | 5,42 | 4,66 | **3,55** | sí |
| Cotopaxi | 6,39 | 10,81 | 12,66 | **5,62** | sí |
| Esmeraldas | 19,13 | 26,19 | 30,89 | 19,74 | sí |
| Galápagos | 6,10 | 11,80 | 11,57 | 6,83 | sí |
| Guayas | 67,26 | 98,66 | 89,04 | 72,03 | sí |
| Imbabura | 1,31 | 2,38 | 1,99 | 1,86 | sí |
| Loja | 6,55 | 9,77 | 15,90 | 7,53 | sí |
| Los Ríos | 19,80 | 28,75 | 73,18 | 21,25 | sí |
| Manabí | 60,12 | 90,23 | 141,16 | **59,76** | sí |
| Morona Santiago | 8,43 | 12,43 | 29,13 | 9,92 | sí |
| Napo | 23,73 | 48,68 | 83,44 | **20,98** | sí |
| Orellana | 15,41 | 31,57 | 48,23 | 17,13 | sí |
| Pastaza | 5,53 | 9,64 | 26,44 | 6,76 | sí |
| Pichincha | 7,10 | 14,52 | 14,15 | **6,77** | sí |
| Santa Elena | 10,57 | 20,26 | 15,05 | 15,12 | sí |
| Santo Domingo | 17,56 | 25,72 | 73,62 | **16,40** | sí |
| Sucumbíos | 9,22 | 13,08 | 20,70 | 10,47 | sí |
| Tungurahua | 0,63 | 0,85 | 0,67 | 0,75 | **no**: sin datos en 2026 |
| Zamora Chinchipe | 20,41 | 34,17 | 46,55 | 23,41 | sí |

En negrita, donde repetir la última semana gana al modelo (8 provincias).

### Recetas probadas (MAE)

| Receta | Selección (2024) | Evaluación (2025–2026) |
|---|---|---|
| global, nivel, sin ONI / ONI 8 / 12 / 16 | 22,50 / 21,93 / 22,38 / 24,69 | 16,22 / 16,86 / 17,22 / 16,92 |
| global, cambio, sin ONI | 20,18 | 15,60 |
| global, cambio, ONI **8** / 12 / 16 | **19,57** / 20,53 / 22,40 | **15,66** / 15,85 / 15,84 |
| por provincia, cambio, ONI 8 | 23,10 | 16,45 |

La receta publicada pasó de ONI 12 a ONI 8 porque, con los datos hasta la SE 49, fue la mejor en 2024.
**El ONI sigue sin demostrar que aporte:** en 2025–2026 la versión sin ONI es algo mejor. Se mantiene
la elegida con 2024, sin escogerla mirando la evaluación.

### Sensibilidad e intervalo

- Entrenando y midiendo con 2021 incluido: MAE 15,69, RMSE 35,35 (casi igual).
- Intervalo del 80 % (cuantiles de los residuos): calibrado con 2024, cubrió el **82,1 %** de 2025–2026.
  Los intervalos publicados usan los residuos de 2024 en adelante. Es desigual entre provincias y en
  El Oro tiende a ser más ancho de lo necesario (en el estudio, 85 % a 1 semana y 92 % a 10).
- **Brotes** (semanas por encima de lo habitual de la época; medido con la receta `oni12` del estudio):
  el modelo no es mejor que repetir la última semana y se queda corto, en El Oro unos 20 casos por
  semana.

## Cuándo no hay pronóstico

Menos de 104 semanas confirmadas, nada publicado en las últimas 6 semanas, o un hueco de más de
8 semanas en el último año. Se responde `disponible: false` con el motivo. Con datos hasta la SE 49,
el semáforo pasa a «sin datos recientes» el **24 de enero de 2027** si no se carga nada nuevo.

## Activación y vuelta atrás

- Nunca se activa un modelo sin pronóstico de **El Oro**.
- Si el activo no lo tiene y el nuevo sí, se activa.
- En general, el nuevo reemplaza al activo si no empeora el error en las semanas que ambos predijeron.
  Con datos más recientes se admite hasta un 2 % más, para no quedarse con un pronóstico viejo.
- Para volver al modelo anterior: `python -m app.activar` (ver el [README](README.md)). El modelo del
  21/12/2026 solo llega a la SE 52/2026: volver a él deja sin pronóstico enero de 2027.

## Nivel de riesgo y tendencia

Reglas del proyecto, **no un umbral oficial del MSP**.

- **Riesgo:** la tasa semanal pronosticada por 100 000 habitantes se compara con los percentiles 50,
  75 y 90 de las tasas de todas las provincias en los 4 años anteriores (hoy 2,06 · 7,15 · 19,71):
  BAJO, MEDIO, ALTO o MUY_ALTO.
- **Freno del canal endémico:** si la provincia no supera el percentil 75 de sus propios casos en
  las mismas semanas (±2) de años anteriores (sin 2021, al menos 3 años), queda como máximo en MEDIO.
- **Tendencia, aparte:** promedio de las semanas estimadas que quedan por delante (4 como máximo; 3, 2
  o 1 al final del pronóstico) frente a las 4 últimas confirmadas.
  ESTABLE si la diferencia no llega al 15 % ni a 3 casos por semana; si llega, SUBE o BAJA.

Próxima semana (23/12/2026): 3 BAJO, 8 MEDIO, 6 ALTO, 5 MUY_ALTO y 2 sin datos; 16 suben, 4 estables
y 2 bajan. La regla anterior marcaba 18 de 22 en ALTO y no distinguía. Los cortes son relativos:
dicen cómo está una provincia frente a las demás y a años recientes, no un riesgo individual.

## Límites

- **Retraso:** el origen es la SE 45 aunque haya cifras preliminares hasta la SE 49. Las
  estimaciones de SE 46–49 suman 8 473 casos y lo publicado, todavía preliminar, 7 504 (+13 %);
  **en El Oro, 278 frente a 371 (−25 %)**, y lo preliminar suele subir: el pronóstico de El Oro puede
  quedarse bajo.
- **El Niño:** 2026 tiene un ONI de 2,73 (SON 2026, archivo de NOAA), fuera del rango de los años de
  entrenamiento. El comportamiento del modelo en esas condiciones no está comprobado.
- Casos notificados: hay subregistro y retraso de notificación. OBSALUD ubica el caso en el
  establecimiento que notifica y las gacetas por inicio de síntomas.
- Clima de la capital provincial, no de todo el territorio.
- El backtest usa las cifras finales de cada semana; en producción las últimas podrían revisarse.

## Sesgos

La Costa aporta la mayoría de los casos y domina el entrenamiento; en la Sierra, con pocos casos,
los errores son pequeños en número pero grandes en proporción, y repetir la última semana suele
ganar. La Amazonía y Galápagos tienen series más irregulares.
