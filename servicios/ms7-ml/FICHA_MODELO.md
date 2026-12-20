# Ficha del modelo: pronóstico semanal de dengue por provincia

**No es un diagnóstico clínico.** Estima cuántos casos se notificarán en una provincia; no dice
nada sobre ninguna persona. Cifras del entrenamiento del 19/12/2026 con datos hasta la SE 48/2026;
las vigentes están en `GET /api/ml/modelo`.

## Qué es

- Gradient Boosting (`HistGradientBoostingRegressor`), **un modelo para todas las provincias**, con
  la provincia como categoría. Un modelo por semana de horizonte (1 a 8).
- Predice el **cambio** de log(1 + casos) respecto de la última semana confirmada.
- Variables: casos de las 4 últimas semanas, la misma semana del año anterior, lluvia acumulada,
  temperatura y humedad (actuales y de 4 semanas antes), época del año, ONI de 12 semanas antes y
  provincia. Ninguna usa datos posteriores a la semana de origen (hay una prueba).
- Semilla fija (42). Cada entrenamiento es una versión; la nueva solo reemplaza a la activa si no
  empeora el error en las semanas que ambas predijeron.

## Datos

- Casos: la serie de `datos-service` (gaceta, OBSALUD, OpenDengue en ese orden). Fuentes,
  licencias y empalme en [FUENTES.md](../../docs/fase5/FUENTES.md).
- **2021 excluido** (ni objetivo ni rezago): el MSP publicó tres totales distintos para ese año
  (20 689, 14 718 y 10 639) y no se puede saber cuál es el correcto.
- **Las semanas preliminares (SE 45 a 48/2026) no se usan** como verdad ni como entrada.
- Una semana sin filas en OBSALUD cuenta como 0; en las demás fuentes es dato faltante.
- No hay filas `DERIVADO_TASA`: el hueco de 2025 se cubrió con la gaceta.
- La población (INEC) no es variable del modelo; solo se usa en las tasas del nivel de riesgo.

## Cómo se valida

Origen móvil con ventana creciente, reentrenando cada 13 semanas; nunca partición aleatoria.
La receta se **elige** con las semanas de 2024 y se **mide** con las de 2025 a SE 44/2026.

## Resultados (2025 a SE 44/2026, 16 131 predicciones, casos por semana)

| Método | MAE | RMSE |
|---|---|---|
| Modelo | **14,29** | 31,48 |
| Repetir la última semana confirmada | 14,78 | **29,95** |
| Estacional ingenua (misma semana del año anterior) | 37,89 | 71,19 |

**Léase así:** el modelo reduce un 62 % el error de la línea base estacional, pero solo un 3 % el
de repetir la última semana, y en RMSE (que castiga los fallos grandes) repetir es mejor.

| Horizonte (semanas) | Modelo MAE / RMSE | Estacional | Repetir |
|---|---|---|---|
| 1 | 8,86 / 16,89 | 37,67 / 70,91 | 9,09 / 16,76 |
| 2 | 10,24 / 19,71 | 37,75 / 71,01 | 10,60 / 19,87 |
| 3 | 12,11 / 24,62 | 37,84 / 71,10 | 12,53 / 24,08 |
| 4 | 13,45 / 27,98 | 37,88 / 71,17 | 13,94 / 27,74 |
| 5 | 15,22 / 32,90 | 38,01 / 71,32 | 15,64 / 30,94 |
| 6 | 17,00 / 37,28 | 37,95 / 71,29 | 17,34 / 34,27 |
| 7 | 17,92 / 38,72 | 38,05 / 71,39 | 18,88 / 37,29 |
| 8 | 19,60 / 43,70 | 37,98 / 71,33 | 20,33 / 40,48 |

El pronóstico de 4 semanas que se muestra corresponde a los horizontes **5 a 8**, porque parte de la
última semana confirmada: los horizontes 1 a 4 ya tienen cifra preliminar publicada. La página
muestra las dos tablas, global y de la provincia. En El Oro el modelo gana a repetir en los 8
horizontes (a 5 semanas: MAE 12,13 frente a 14,67; a 8: 16,97 frente a 21,62).

### Por provincia (MAE, todos los horizontes)

| Provincia | Modelo | RMSE modelo | Estacional | Repetir | Pronóstico |
|---|---|---|---|---|---|
| El Oro | 12,99 | 19,09 | 57,53 | 15,61 | sí |
| Azuay | 7,29 | 10,99 | 12,04 | **5,59** | sí |
| Bolívar | 4,79 | 7,04 | 8,50 | 5,15 | sí |
| Cañar | 5,49 | 8,78 | 12,51 | **5,42** | sí |
| Carchi | 0,72 | 1,44 | 0,75 | 0,92 | **no**: sin datos en 2026 |
| Chimborazo | 3,53 | 5,12 | 4,70 | **3,33** | sí |
| Cotopaxi | 5,98 | 9,93 | 12,59 | **5,17** | sí |
| Esmeraldas | 18,44 | 25,15 | 30,71 | 18,75 | sí |
| Galápagos | 6,31 | 12,19 | 11,89 | 7,01 | sí |
| Guayas | 59,96 | 87,52 | 85,59 | 61,92 | sí |
| Imbabura | 1,32 | 2,37 | 2,00 | 1,82 | sí |
| Loja | 6,09 | 8,90 | 15,66 | 6,69 | sí |
| Los Ríos | 17,61 | 25,51 | 72,76 | 19,04 | sí |
| Manabí | 53,34 | 77,59 | 135,69 | **51,03** | sí |
| Morona Santiago | 7,96 | 11,75 | 29,45 | 9,03 | sí |
| Napo | 20,67 | 43,72 | 83,71 | **19,09** | sí |
| Orellana | 13,09 | 26,21 | 48,44 | 15,09 | sí |
| Pastaza | 5,23 | 9,08 | 26,53 | 6,29 | sí |
| Pichincha | 6,57 | 13,74 | 13,70 | **6,19** | sí |
| Santa Elena | 10,31 | 19,82 | 15,09 | 13,69 | sí |
| Santo Domingo | 16,45 | 24,41 | 73,03 | **15,31** | sí |
| Sucumbíos | 8,77 | 12,47 | 20,82 | 9,85 | sí |
| Tungurahua | 0,62 | 0,84 | 0,67 | 0,75 | **no**: sin datos en 2026 |
| Zamora Chinchipe | 19,32 | 32,39 | 47,34 | 21,97 | sí |

En negrita, donde repetir la última semana gana al modelo (8 provincias).

### Recetas probadas (MAE)

| Receta | Selección (2024) | Evaluación (2025–2026) |
|---|---|---|
| global, nivel, sin ONI / ONI 8 / 12 / 16 | 20,50 / 19,89 / 19,51 / 21,45 | 14,74 / 15,24 / 15,49 / 15,25 |
| global, cambio, sin ONI | 17,66 | 14,09 |
| global, cambio, ONI 8 / **12** / 16 | 17,32 / **17,10** / 18,80 | 14,12 / **14,29** / 14,27 |
| por provincia, cambio, ONI 12 | 21,07 | 15,12 |

**El ONI no demostró aportar:** ganó en 2024 por poco, y en 2025–2026 la versión sin ONI fue
algo mejor. Se mantiene la elegida con 2024, sin escogerla mirando la evaluación.

### Sensibilidad e intervalo

- Entrenando y midiendo con 2021 incluido: MAE 14,34, RMSE 31,55 (casi igual).
- Intervalo del 80 % (cuantiles de los residuos): calibrado con 2024, cubrió el **80,1 %** de 2025–2026.
  Los intervalos publicados usan los residuos de 2024 a 2026.

## Cuándo no hay pronóstico

Menos de 104 semanas confirmadas, nada publicado en las últimas 6 semanas, o un hueco de más de
8 semanas en el último año. Se responde `disponible: false` con el motivo.

## Nivel de riesgo y tendencia

Reglas del proyecto, **no un umbral oficial del MSP**.

- **Riesgo:** la tasa semanal pronosticada por 100 000 habitantes se compara con los percentiles 50,
  75 y 90 de las tasas de todas las provincias en los 4 años anteriores (hoy 2,06 · 7,15 · 19,71):
  BAJO, MEDIO, ALTO o MUY_ALTO.
- **Freno del canal endémico:** si la provincia no supera el percentil 75 de sus propios casos en
  las mismas semanas (±2) de años anteriores (sin 2021, al menos 3 años), queda como máximo en MEDIO.
- **Tendencia, aparte:** promedio de las 4 semanas pronosticadas frente a las 4 últimas confirmadas.
  ESTABLE si la diferencia no llega al 15 % ni a 3 casos por semana; si llega, SUBE o BAJA.

Próxima semana (19/12/2026): 3 BAJO, 9 MEDIO, 6 ALTO, 4 MUY_ALTO y 2 sin datos; 11 suben, 8 estables
y 3 bajan. La regla anterior marcaba 18 de 22 en ALTO y no distinguía. Los cortes son relativos:
dicen cómo está una provincia frente a las demás y a años recientes, no un riesgo individual.

## Límites

- **Retraso:** el origen es la SE 44 aunque haya cifras preliminares hasta la SE 48. Las
  estimaciones de SE 45–48 suman 6 408 casos y lo publicado, todavía preliminar, 7 223 (−11 %);
  en El Oro, 199 frente a 307 (−35 %).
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
