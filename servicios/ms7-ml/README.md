# ml-service (ms7)

Pronóstico semanal de dengue por provincia (Python 3.12, FastAPI, scikit-learn). Puerto
`127.0.0.1:8087`. Qué predice, con qué error y con qué límites: [FICHA_MODELO.md](FICHA_MODELO.md).

Lee las series **solo** por la API de `datos-service`. Es dueño de la base `vectortrack_ml`
(`modelos`, `predicciones`, `backtests`) y del volumen `ml-modelos`. Escucha `datos.updated`
para reentrenar y publica `forecast.updated` en `eventos:pronosticos`.

| Método y ruta | Rol |
|---|---|
| `GET /health` | — |
| `GET /api/ml/pronostico?provincia=EL_ORO&semanas=4` (1 a 16; 4 si no se indica) | SUPERVISOR, ADMIN, SERVICIO |
| `GET /api/ml/riesgo` | SUPERVISOR, ADMIN, SERVICIO |
| `GET /api/ml/semaforo?provincia=EL_ORO` | cualquier rol con sesión (el gateway abre solo esta ruta exacta, de solo lectura) |
| `GET /api/publico/semaforo`: solo `nivel` y `fechaInicio` de El Oro, con el mismo cálculo; `SIN_DATOS` si el dato tiene más de 6 semanas | ninguno |
| `GET /api/ml/modelo` | SUPERVISOR, ADMIN, SERVICIO |
| `POST /api/ml/entrenar` (202; 409 si ya entrena) | ADMIN |

`/riesgo` da por provincia el nivel (BAJO a MUY_ALTO) y, aparte, la tendencia; `/pronostico` incluye
el error por horizonte. Las reglas están en la ficha.

`semanas` limita cuántas estimaciones por delante se devuelven. El modelo calcula hasta 10 desde la
última semana confirmada; pedir más (hasta 16) devuelve las que haya. Los días en que quedan menos de
4 por delante, la tendencia y el semáforo promedian solo las que quedan.

### Activación y vuelta atrás

Al entrenar, el modelo nuevo se activa según las reglas de la [ficha](FICHA_MODELO.md#activación-y-vuelta-atrás);
nunca si deja a El Oro sin pronóstico. Para cambiarlo a mano:

```powershell
docker compose exec ml-service python -m app.activar --lista
```

```powershell
docker compose exec ml-service python -m app.activar --anterior
```

También admite una versión concreta en lugar de `--anterior`. Ojo: el siguiente `datos.updated`
reentrena y puede volver a activar un modelo más nuevo; para quedarse en el anterior, no ejecutar la
ingesta.

### Semáforo de la app móvil

`/semaforo` devuelve el nivel de la semana más reciente de la provincia (`VERDE`, `AMARILLO`, `NARANJA`, `ROJO` o `SIN_DATOS`), si es preliminar, las razones como códigos (la app compone los textos), el rango previsto de las próximas semanas (desde la actual, 4 como máximo) y `nivelPanel`. Nunca datos por persona.

- **Regla del proyecto, no un umbral oficial:** compara los casos de la semana con la misma semana (±2) de hasta 14 años anteriores de la propia provincia (mínimo 3 años): verde hasta el P75, amarillo hasta el P90, naranja hasta 1,5 × P90 y rojo por encima.
- **Relación con el nivel del panel (`/riesgo`):** no son lo mismo. El del panel mira el **pronóstico de la próxima semana**, por 100 000 habitantes, frente a los percentiles 50/75/90 de **todas las provincias**, y no pasa de MEDIO si el canal endémico está dentro o debajo. El semáforo mira lo **ya notificado esta semana** (incluye lo preliminar) frente a la historia de la misma provincia. Por eso pueden diferir, y la respuesta lleva `nivelPanel` para poder explicarlo; la app lo dice en «¿Cómo se relaciona con el panel?».
- Se calcula al entrenar y se guarda en `predicciones[].semaforo`. Un modelo activo anterior no lo trae: `/semaforo` responde **503** y al arrancar el servicio se reentrena una vez con los mismos datos (o `POST /api/ml/entrenar`).
- Con más de 6 semanas sin dato nuevo, `desactualizado: true`: la app muestra «sin datos recientes» y no pinta un color.

Variables: ver el bloque de `ml-service` en `.env.example`.

## Probar

```powershell
docker run --rm -v "${PWD}/servicios/ms7-ml:/app" -v vectortrack-ml-pip:/root/.cache/pip -w /app python:3.12-slim sh -c "pip install -q -r requirements-dev.txt && python -m pytest -q -p no:cacheprovider"
```

```powershell
docker compose up -d --build ml-service
```

La primera vez entrena solo al arrancar (unos minutos); `docker compose logs -f ml-service`
muestra `modelo ... activado`. Las pruebas usan series SIMULADAS; el servicio, datos reales.
