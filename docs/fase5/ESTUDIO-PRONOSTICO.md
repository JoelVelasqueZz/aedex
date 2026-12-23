# Estudio del pronóstico (23/12/2026)

¿Se puede pronosticar mejor y más lejos? Código en `servicios/ms7-ml/estudio/`; no escribe en ninguna
base. Qué se publicó y con qué criterio, en la [ficha](../../servicios/ms7-ml/FICHA_MODELO.md).

## Resultado

**No hay una mejora consistente: se queda el procedimiento de siempre.** Con el criterio fijado de
antemano el pronóstico llegaba a la SE 52/2026; relajado después de ver los resultados, llega a la
SE 3/2027. Febrero de 2027 no es fiable.

## Cómo se midió

- **Datos:** reales, hasta la SE 49/2026 (confirmados hasta la SE 45), congelados
  (sha256 `cb265fe5c810ec4e2c607321e492eeb84f7fbd4b3490328a5e382c17d2c2d9e3`). 2021 excluido.
- **Horizontes:** 1 a 16 semanas. Siempre se entrena con el pasado, reentrenando cada 13 semanas; hay
  una comprobación de que cambiar el futuro no cambia ninguna variable.
- **Selección:** semanas de 2023 y 2024. **Prueba final:** 2025 a SE 45/2026, abierta una sola vez con
  el candidato ya escrito. Para los candidatos nuevos es un periodo virgen; las recetas anteriores ya
  se habían medido en 2025–2026.
- **Referencias:** repetir la última semana confirmada, promedio de la época (misma semana ±2 de todos
  los años anteriores) y misma semana del año anterior.
- **Candidatos:** la receta activa (`oni12`), la misma sin ONI, un modelo lineal (Ridge) y una mezcla
  del mejor modelo suelto con repetir y el promedio, con pesos por distancia.

## Selección (2023–2024)

| Método | MAE |
|---|---|
| Mezcla (elegida) | 18,35 |
| Lineal | 18,53 |
| Sin ONI | 19,25 |
| Repetir la última semana | 19,31 |
| Receta activa | 19,83 |
| Misma semana del año anterior | 27,77 |
| Promedio de la época | 29,54 |

## Prueba final (2025 a SE 45/2026, horizontes 1 a 16)

| Método | MAE | MAE El Oro | MAE en brotes | Intervalo 80 %: país / El Oro |
|---|---|---|---|---|
| Receta activa | 19,57 | 16,27 | 39,21 | 84 % / 90 % |
| Mezcla | 19,67 | 18,15 | 37,77 | 80 % / 84 % |
| Repetir la última semana | 20,98 | 21,45 | 38,17 | — |
| Promedio de la época | 30,14 | 18,19 | 61,68 | — |
| Misma semana del año anterior | 38,40 | 57,54 | — | — |

La mezcla calibra mejor el intervalo, pero no gana en el país (diferencia +0,10 casos; margen del 95 %
por bloques de 8 semanas, de −2,27 a +2,38) y empeora El Oro (+1,89). No cumple el criterio: ser
mejor que la receta activa y que las referencias en los dos periodos, con una ventaja que no incluya
el cero, sin empeorar El Oro ni más de un 5 % en brotes.

## Por distancia, con la receta activa (MAE)

| Distancia | Semana | País: modelo / repetir / promedio | El Oro: modelo / repetir / promedio | Cubre país / El Oro |
|---|---|---|---|---|
| 1 | 46 | 9,0 / 9,3 / 30,0 | 10,6 / 11,1 / 18,2 | 81 / 83 % |
| 4 | 49 | 13,8 / 14,1 / 30,2 | 11,6 / 14,2 / 18,2 | 84 / 90 % |
| 8 | 1 de 2027 | 19,9 / 20,5 / 30,1 | 17,7 / 21,8 / 18,2 | 83 / 87 % |
| 10 | 3 de 2027 | 22,6 / 23,6 / 30,1 | 18,0 / 22,9 / 18,2 | 86 / 94 % |
| 12 | 5 de 2027 | 24,1 / 26,6 / 30,2 | 19,5 / 26,9 / 18,2 | 85 / 94 % |
| 16 | 9 de 2027 | 27,6 / 31,7 / 30,2 | 20,9 / 32,1 / 18,2 | 85 / 93 % |

## Brotes

Semanas por encima del percentil 75 de la misma época, con 10 casos o más. Receta activa:

| Conjunto | Modelo MAE | Repetir | Sesgo del modelo | Cubre |
|---|---|---|---|---|
| País | 39,2 | 38,2 | −27,6 | 88 % |
| El Oro | 25,8 | 26,2 | −20,2 | 97 % |
| El Oro, brote SE 9–28/2025 | 33,0 | 37,2 | −21,3 | 90 % |

**En brotes no es mejor que repetir la última semana y se queda corto.** No sirve para anunciar la
magnitud de un brote.

## Intervalo del 80 %

Con la receta activa: 84 % en el país y 90 % en El Oro. Entre provincias va del 60 % (Zamora
Chinchipe) al 98 % (Los Ríos, Manabí). Calibrarlo por provincia deja el país en 80 %, pero hay
provincias que cubren el 48 %: se mantiene el intervalo por distancia.

## Comprobación de la receta publicada

Con los datos nuevos, la elección de siempre entre 9 recetas (con 2024) publicó `oni8` en lugar de
`oni12`. Se comprobó, sin usarlo para elegir, en el periodo final:

| Receta | MAE / El Oro | Cubre país / El Oro | Criterio fijado | Criterio relajado |
|---|---|---|---|---|
| `oni8` (publicada) | 19,55 / 15,81 | 83 / 90 % | hasta la distancia 8 | hasta la 11 |
| `oni12` (anterior) | 19,57 / 16,27 | 84 / 90 % | hasta la 7 | hasta la 10 |

## Límites

- El Niño (ONI 2,73) está fuera del rango de los años de entrenamiento.
- El backtest usa las cifras finales de cada semana; las preliminares suelen subir.
- Las distancias largas tienen pocas semanas independientes: los errores son aproximados.

## Repetirlo

Desde la raíz, con el stack levantado. Copia las series (no escribe en ninguna base):

```powershell
docker compose run --rm --no-deps -v "${PWD}/servicios/ms7-ml/estudio:/srv/estudio:ro" -v "${PWD}/respaldos/estudio-nuevo:/datos" ml-service sh -c "python -m estudio.congelar > /datos/series.json.gz"
```

Selección y prueba final (unos minutos; la prueba final no se abre dos veces sobre la misma carpeta):

```powershell
docker run --rm -v "${PWD}/servicios/ms7-ml:/app" -v "${PWD}/respaldos/estudio-nuevo:/datos" -v vectortrack-ml-pip:/root/.cache/pip -w /app python:3.12-slim sh -c "pip install -q -r requirements.txt && python -m estudio.correr seleccion --datos /datos && python -m estudio.correr final --datos /datos"
```

Comprobar una receta concreta con los dos criterios: la misma orden con
`python -m estudio.correr control --rezago 8 --datos /datos`.

`respaldos/` no se versiona: con datos más nuevos el sha256 y las cifras cambian.
