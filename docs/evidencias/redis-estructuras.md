# Evidencias: Redis con estructuras reales

Comandos para Redis Insight (conexión `127.0.0.1:6380`, con la contraseña `REDIS_PASSWORD` de `.env`; no capturar la pantalla de conexión). Los datos de inspección y de reportes del stack local son **simulados**.

Buscar claves con `SCAN`, nunca con `KEYS`: repetir con el cursor devuelto hasta que sea `0`.

```redis
SCAN 0 MATCH ranking:ipo:* COUNT 100
SCAN 0 MATCH activas:* COUNT 100
SCAN 0 MATCH visitadas:* COUNT 100
SCAN 0 MATCH activos:ciudadanos:* COUNT 100
```

Cambiar `2026-50` y `z-demo` por la semana y la zona que devuelva `SCAN`.

## Sorted set: ranking por IPO

```redis
TYPE ranking:ipo:2026-50
ZRANGE ranking:ipo:2026-50 0 -1 REV WITHSCORES
TTL ranking:ipo:2026-50
MEMORY USAGE ranking:ipo:2026-50
```

## Sets: cobertura semanal

```redis
SCARD activas:z-demo
SCARD visitadas:z-demo:2026-50
SDIFF activas:z-demo visitadas:z-demo:2026-50
TTL visitadas:z-demo:2026-50
TTL activas:z-demo
```

`SDIFF` lista las ovitrampas activas que faltan por visitar. `activas:{zona}` no vence (`TTL` = -1).

## HyperLogLog: ciudadanos distintos

```redis
PFCOUNT activos:ciudadanos:2026-50
TTL activos:ciudadanos:2026-50
MEMORY USAGE activos:ciudadanos:2026-50
```

## Reconstrucción desde MongoDB

Borrar **solo** una clave derivada y volver a abrir el Resumen del panel: la cifra es la misma y la clave reaparece.

```redis
UNLINK ranking:ipo:2026-50
EXISTS ranking:ipo:2026-50
```
