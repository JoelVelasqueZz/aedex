# notification-service

Alertas de la plataforma (NestJS), en `http://127.0.0.1:8084` (a través del gateway: `http://127.0.0.1:8080/api/notificaciones`). Consume `inspection.created`, aplica reglas, guarda las alertas en su propia base (`notification_db`) y las empuja por SSE. No lee las bases de otros servicios.

## Reglas de alerta

Usan solo los campos del evento (`zona_id`, `tipo`, `huevos`, `timestamp`, `objeto_id`, `inspeccion_id`). Hablan de huevos y criaderos: **nunca de casos ni de personas, y no son un diagnóstico**.

| Regla | Cuándo | Severidad |
|---|---|---|
| `OVITRAMPA_POSITIVA` | Ovitrampa con huevos | `BAJA` 1–19, `MEDIA` 20–49, `ALTA` 50 o más |
| `CRIADERO_CON_HUEVOS` | Punto crítico o vivienda con huevos | `ALTA` |
| `ZONA_REINCIDENTE` | 3 ovitrampas **distintas** con huevos en la misma zona dentro de 7 días | `CRITICA` |

### `ZONA_REINCIDENTE`

- **Cuándo se cumple:** ventana móvil de 7 días `(fin − 7 d, fin]` que contenga la inspección recibida, con al menos 3 ovitrampas distintas con huevos. El `fin` es el `timestamp` de la inspección; solo es posterior si esta llega tarde (registrada sin señal) y completa una ventana con otras más nuevas.
- **Cuántas veces:** como mucho **una por zona y semana ISO** (UTC) del fin de la ventana. La ventana decide si hay alerta; la semana solo evita repetirla. Por eso, positivas el domingo y el lunes comparten ventana y pueden dar una alerta en cada semana.

Las inspecciones de ovitrampa con huevos se guardan 30 días en `positivas` para calcular la ventana. Umbrales: `ALERTA_UMBRAL_MEDIA`, `ALERTA_UMBRAL_ALTA`, `ALERTA_REINCIDENCIA_MINIMO`.

## API

Todo exige JWT con rol `SUPERVISOR` o `ADMIN`, salvo `/health`.

| Método y ruta | Qué hace |
|---|---|
| `GET /api/notificaciones?pagina=&tamano=&severidad=&zona_id=` | `{items, pagina, tamano, total}`, de la más nueva a la más antigua. 20 por página, máximo 100. `zona_id` admite varias separadas por comas. |
| `GET /api/notificaciones/stream` | SSE. Cada alerta llega como `id`, `event: alerta`, `data`. Con `Last-Event-ID` repone hasta 100 perdidas. Latido cada 25 s. |
| `GET /api/notificaciones/umbrales` | `{media, alta}`: huevos desde los que una ovitrampa da alerta `MEDIA` o `ALTA`. El mapa del panel los usa para el tamaño de los símbolos. |
| `GET /health` | MongoDB y Redis responden. |

El token del SSE va en la cabecera `Authorization` (usar `fetch`, no `EventSource`, para no ponerlo en la URL). La conexión se cierra cuando vence el token.

Una alerta: `id, regla, severidad, zona_id, inspeccion_id, mensaje, ocurrida_en, creada_en` y, según la regla, `objeto_id` y `huevos`, u `ovitrampas`. Sin técnico, correo ni ubicación.

## Eventos

| | |
|---|---|
| Consume | `eventos:inspecciones`, grupo `notification-service`. Confirma tras guardar; reintenta con `XAUTOCLAIM`; a la 5.ª entrega pasa a `eventos:inspecciones:dlq:notification`. El grupo empieza en `0`, así que la primera vez procesa también las inspecciones anteriores. |
| Publica | `alert.raised` en el stream `eventos:alertas` y la alerta completa en el canal Pub/Sub `alertas`. |

La entrega es al menos una vez. Repetir un evento no duplica alertas (índices únicos).

`demo.borrado` (con `lote`) quita las alertas y positivas de los [datos de demostración](../../docs/DATOS-DEMO.md); sin lote no borra nada.

## Probar

```powershell
docker run --rm -v "${PWD}/servicios/ms4-notificaciones:/app" -v vectortrack-notification-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

```powershell
docker compose up -d --build; powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1
```
