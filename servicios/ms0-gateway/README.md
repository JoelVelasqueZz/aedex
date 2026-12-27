# api-gateway

Puerta de entrada de la plataforma (NestJS), en `http://127.0.0.1:8080`. No tiene base de datos ni lógica de negocio: enruta, limita y filtra. Cada servicio sigue validando el JWT y el rol; en `/api/datos`, `/api/ml`, `/api/epi`, `/api/trampas/cobertura`, `/api/inspecciones/participacion`, `/api/inspecciones/reportes` y `/api/inspecciones/revision` el gateway ya rechaza con 403 los roles que no corresponden.

## Rutas

La ruta no se reescribe.

| Prefijo | Servicio |
|---|---|
| `/api/auth/users/nombres` (ruta exacta) | auth-service (SUPERVISOR o ADMIN; solo lectura) |
| `/api/auth/users` | auth-service (ADMIN) |
| `/api/auth` | auth-service |
| `/api/zonas`, `/api/objetos`, `/api/etiquetas` | tag-service |
| `/api/inspecciones`, `/api/trampas`, `/api/geolab` | inspection-service |
| `/api/asignaciones` | inspection-service (TECNICO, SUPERVISOR o ADMIN; escribir, SUPERVISOR o ADMIN) |
| `/api/notificaciones` | notification-service |
| `/api/datos` | datos-service (SUPERVISOR o ADMIN; escribir, ADMIN) |
| `/api/datos/situacion/ciudadano` (ruta exacta) | datos-service (cualquier rol) |
| `/api/ml/semaforo` (ruta exacta) | ml-service (cualquier rol; solo lectura: `escritura: []`) |
| `/api/ml` | ml-service (SUPERVISOR o ADMIN; escribir, ADMIN) |
| `/api/epi/canton/semana` (ruta exacta) | epi-service (cualquier rol; solo lectura) |
| `/api/epi` | epi-service (SUPERVISOR o ADMIN) |
| `/api/inspecciones/participacion` | inspection-service (SUPERVISOR o ADMIN; escribir, ADMIN) |
| `/api/inspecciones/reportes` | inspection-service (CIUDADANO) |
| `/api/inspecciones/revision` | inspection-service (SUPERVISOR o ADMIN, también para leer; prefijo aparte para no ampliar los roles de `/reportes`) |
| `/api/trampas/cobertura` | inspection-service (TECNICO, SUPERVISOR o ADMIN; escribir, ADMIN) |
| `/api/trampas/ultimas-lecturas` (ruta exacta) | inspection-service (TECNICO, SUPERVISOR o ADMIN; solo lectura) |
| `GET /api/publico/mapa`, `GET /api/publico/contornos` (rutas exactas) | inspection-service (**sin token**, solo lectura) |
| `GET /api/publico/tendencia` (ruta exacta) | datos-service (**sin token**, solo lectura) |
| `GET /api/publico/semaforo` (ruta exacta) | ml-service (**sin token**, solo lectura) |
| `/health` | el propio gateway (sin token) |
| `GET /api/config` | el propio gateway (sin token): solo `{"mostrarEtiquetaSimulado": true}` |
| `GET /api/config/movil` | el propio gateway (sin token): configuración de la app móvil, `{versionMinima, versionRecomendada, mantenimiento:{activo,mensaje,hasta}, elNino, contacto}` |

`/api/config` es de presentación, lleva `Cache-Control: no-cache` y cuenta para el límite general. No debe crecer con nada más sensible. Ver [DISENO.md](../../docs/DISENO.md#etiqueta-simulado). `/api/config/movil` es aparte para no tocar ese contrato: sale de variables de entorno, lleva los mismos `Cache-Control: no-cache` y límite, y sin variables devuelve valores que no bloquean la app.

## Qué hace con cada petición

- **JWT:** salvo `POST /api/auth/login`, `/api/auth/register`, `/api/auth/google`, `/api/auth/google/inicio`, `/api/auth/segundo-factor`, `/api/auth/segundo-factor/alta` y `/api/auth/segundo-factor/alta/confirmar` (llevan un ticket y cuentan para el límite de ingreso), y las rutas marcadas `publica` cuando son GET o HEAD, exige un token `Bearer` con firma y vigencia válidas (401). La cabecera `Authorization` llega intacta al servicio. Las cookies no se reenvían.
- **Corte de sesiones** (401 con `codigo: "CUENTA_CAMBIADA"`): lee `auth:corte:{id}` en Redis y rechaza los tokens emitidos hasta ese milisegundo. Lo anota auth-service al desactivar a alguien o cambiarle el rol.
- **CORS:** solo los orígenes de `CORS_ORIGINS`. Expone `X-Total-Count` y `X-Correlation-Id`.
- **Cabeceras de seguridad:** Helmet.
- **Límite de peticiones** (429): por minuto e IP, en Redis (`ratelimit:general:{ip}`, `ratelimit:login:{ip}` y `ratelimit:publico:{ip}`). Lo público cuenta también en el general.
- **Cuerpo máximo** (413): `GATEWAY_MAX_BODY_BYTES`, con o sin `Content-Length`.
- **Errores del servicio:** 503 si está apagado, 502 si responde mal o se corta, 504 si supera `GATEWAY_TIMEOUT_MS`. El cuerpo es `{statusCode, error, servicio, correlacion}`. `/api/notificaciones/stream` (SSE) no tiene tiempo de espera.
- **Correlación:** usa `X-Correlation-Id` si es un UUID; si no, crea uno. Lo reenvía, lo devuelve y lo escribe en el log junto con método, ruta (sin query), servicio, estado y tiempo. Nunca registra tokens, cuerpos ni IP.

## Si Redis cae

El gateway **no se cae**: deja pasar las peticiones sin limitar y sin mirar el corte de sesiones (fail-open), escribe una sola vez `Redis no responde: límite de peticiones desactivado` y, cuando Redis vuelve, se reconecta solo y escribe `límite de peticiones restablecido` con la primera petición.

Demostración (afecta a todo el stack mientras Redis está parado):

```powershell
docker compose stop redis
```

```powershell
docker compose logs --tail 20 api-gateway
```

```powershell
docker compose start redis
```

## Variables de entorno

| Variable | Por defecto |
|---|---|
| `JWT_SECRET` | obligatoria (la misma de auth-service) |
| `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` | `localhost`, `6380`, vacío |
| `AUTH_SERVICE_URL`, `TAG_SERVICE_URL`, `INSPECTION_SERVICE_URL`, `NOTIFICATION_SERVICE_URL` | `http://localhost:8081` a `8084` (en compose, los nombres internos) |
| `DATOS_SERVICE_URL`, `ML_SERVICE_URL`, `EPI_SERVICE_URL` | `http://localhost:8086`, `8087`, `8085` (en compose, los nombres internos) |
| `CORS_ORIGINS` | panel (4200, 8088), app (8100) y WebView de Capacitor |
| `RATE_LIMIT_POR_MIN`, `RATE_LIMIT_LOGIN_POR_MIN`, `RATE_LIMIT_PUBLICO_POR_MIN` | 300, 10, 120 |
| `TRUST_PROXY_HOPS` | 0. Proxys de confianza delante (en producción 1, Caddy): los límites usan la IP real del cliente. Con 0 se ignora `X-Forwarded-For`. No subirlo sin un proxy delante: cualquiera podría falsificar su IP |
| `GATEWAY_MAX_BODY_BYTES`, `GATEWAY_TIMEOUT_MS` | 6291456, 15000 |
| `APP_VERSION_MINIMA`, `APP_VERSION_RECOMENDADA` | `0.0.0` (formato `1.2.3`; una app instalada menor a la mínima pide actualizar) |
| `MANTENIMIENTO_ACTIVO`, `MANTENIMIENTO_MENSAJE`, `MANTENIMIENTO_HASTA` | `false`, vacío, vacío (solo «true» enciende la pantalla de mantenimiento; la fecha va en ISO 8601) |
| `EL_NINO_ESTADO` | `NO` (solo `FUERTE` enciende la tarjeta informativa de El Niño) |
| `CONTACTO_APP` | vacío (la pantalla Ayuda dice «equipo AEDEX» sin correo) |
| `MOSTRAR_ETIQUETA_SIMULADO` | `true` (solo `false` oculta la etiqueta «SIMULADO»; en el sitio público, siempre `true`) |

## Limitaciones

- La IP es la de la conexión. No se confía en `X-Forwarded-For` (se podría falsear), así que detrás de un proxy (el nginx del panel en Docker) o de la red de Docker varios clientes comparten el mismo cupo.
- Sin HTTPS: en local es HTTP sobre `127.0.0.1`.
- El cupo se cuenta por ventanas fijas de un minuto.

## Probar

```powershell
docker run --rm -v "${PWD}/servicios/ms0-gateway:/app" -v vectortrack-gateway-node-modules:/app/node_modules -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app node:24-alpine sh -c "npm ci && npm test"
```

```powershell
docker compose up -d --build api-gateway; curl.exe -i http://127.0.0.1:8080/health
```
