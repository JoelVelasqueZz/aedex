# epi-service (ms5-epi)

Indicadores de ovitrampas por zona y semana epidemiológica. Java 21 + Spring Boot, MongoDB y Redis.
Puerto 127.0.0.1:8085; por el gateway, `/api/epi`.

## Datos
- Consume `eventos:inspecciones` (`inspection.created`) y `eventos:zonas` (`zona.updated`) con el
  grupo `epi-service`. A la quinta entrega fallida: `eventos:inspecciones:dlq:epi` o `eventos:zonas:dlq`.
- Base `vectortrack_epi`: `conteos_huevos` (time-series, solo `OVITRAMPA`, sin técnico) y `zonas`.
- Cada punto guarda su `origen`: `SIMULADO` o `CAMPO`, según `EPI_DATOS_SIMULADOS` al recibirlo. Lo que trae `lote` ([datos de demostración](../../docs/DATOS-DEMO.md)) es siempre `SIMULADO` y `demo.borrado` lo quita.

## API
`GET /api/epi/indicadores?zona=z-demo&desde=2026-45&hasta=2026-51` (SUPERVISOR o ADMIN). Sin `zona`,
todas; sin rango, las últimas 8 semanas; máximo 53.

Por fila: `ovitrampas_leidas`, `ovitrampas_positivas`, `indice_positividad` (IPO, %), `huevos`,
`promedio_huevos` (por ovitrampa leída), `densidad_huevos` (IDH, por positiva) y `origen`
(`SIMULADO`, `CAMPO`, `MIXTO` o `null`). Sin lecturas los índices son `null`, no 0.

Caché `cache:indicadores:{zona}:{semana}`, TTL `EPI_CACHE_TTL_S` (300 s), borrada al llegar eventos.

## Tendencia del cantón (app móvil)
`GET /api/epi/canton/semana?canton=Machala` (cualquier rol con sesión; el gateway lo abre solo a esta ruta exacta, el resto de `/api/epi` sigue en SUPERVISOR o ADMIN). El cantón debe ser uno de los 14 de El Oro (400 si no); no distingue mayúsculas ni tildes (`MACHALA`, `pinas`) y la respuesta lleva el nombre oficial.
Compara las dos últimas **semanas completas** sumando las zonas del cantón (el cantón de una zona es su campo `parroquia`, por convención de la siembra). Devuelve solo `{canton, semana_anterior, semana_actual, lecturas:{anterior,actual}, tendencia, motivo, origen}`: **nunca** índices, zonas ni ovitrampas sueltas.
- `tendencia` es `SUBE`, `BAJA` o `ESTABLE`, o `null` con `motivo: POCAS_LECTURAS` si alguna de las dos semanas tiene menos de **8 lecturas** o hay menos de 2 ovitrampas.
- Solo hay flecha si el IPO cambia **15 puntos o más** y las positivas cambian al menos 2; si no, `ESTABLE`.
- `origen` (`SIMULADO`, `CAMPO`, `MIXTO`) permite que la app rotule los datos de demostración.

## Ranking por IPO
`GET /api/epi/ranking?semana=2026-50` (SUPERVISOR o ADMIN; por defecto, la semana actual): `zonas` ordenadas por IPO, con ovitrampas leídas y `origen`, y `sin_lecturas` aparte (nunca como 0 %). `calculado_con` dice si salió de `redis` o de `mongodb`.
`POST /api/epi/ranking/reconstruir?semana=` (ADMIN) rehace la clave desde MongoDB.

Sorted set `ranking:ipo:{semana}`, TTL 90 días. Cada inspección recalcula su zona (`ZADD`, sin `ZINCRBY`), así que reentregar el evento no suma dos veces.

## Limitaciones
- **Correcciones y anulaciones:** `inspection-service` no las permite. Si un `inspeccion_id` llega otra
  vez con otros huevos se conserva el primero. Si algún día se añaden, hará falta un evento de reemplazo
  por `inspeccion_id` (borrar el punto, insertar el nuevo e invalidar las dos semanas).
- **Una sola instancia:** la time-series no admite índice único; se deduplica consultando antes de insertar.
- Solo se reconstruye lo que siga en los streams (`MAXLEN ~10000`).
- Una zona sin evento en el stream sale con `zona_nombre: null` hasta un `PATCH` de la zona.
- Una consulta simultánea a un evento puede cachear el valor anterior hasta que venza el TTL.

## Pruebas (desde la raíz)

```powershell
docker run --rm -v "${PWD}/servicios/ms5-epi:/app" -v vectortrack-m2:/root/.m2 -v /var/run/docker.sock:/var/run/docker.sock -e TESTCONTAINERS_HOST_OVERRIDE=host.docker.internal -w /app maven:3.9-eclipse-temurin-21 mvn -B test
```
