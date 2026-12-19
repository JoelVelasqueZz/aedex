# ml-service (ms7)

Pronóstico semanal de dengue por provincia (Python 3.12, FastAPI, scikit-learn). Puerto
`127.0.0.1:8087`. Qué predice, con qué error y con qué límites: [FICHA_MODELO.md](FICHA_MODELO.md).

Lee las series **solo** por la API de `datos-service`. Es dueño de la base `vectortrack_ml`
(`modelos`, `predicciones`, `backtests`) y del volumen `ml-modelos`. Escucha `datos.updated`
para reentrenar y publica `forecast.updated` en `eventos:pronosticos`.

| Método y ruta | Rol |
|---|---|
| `GET /health` | — |
| `GET /api/ml/pronostico?provincia=EL_ORO&semanas=4` | SUPERVISOR, ADMIN, SERVICIO |
| `GET /api/ml/riesgo` | SUPERVISOR, ADMIN, SERVICIO |
| `GET /api/ml/modelo` | SUPERVISOR, ADMIN, SERVICIO |
| `POST /api/ml/entrenar` (202; 409 si ya entrena) | ADMIN |

`/riesgo` da por provincia el nivel (BAJO a MUY_ALTO) y, aparte, la tendencia; `/pronostico` incluye
el error por horizonte. Las reglas están en la ficha.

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
