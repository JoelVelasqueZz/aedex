# Panel web

Angular 22 (standalone, zoneless) con Leaflet. Para supervisión y administración: habla solo con el API gateway.

Hecho: entrada, navegación por rol, tema, alta de usuarios (solo ADMIN) y mapa de análisis de la geobase **simulada**. Resumen, inspecciones y alertas todavía no.

## Ejecutar

Requiere el stack levantado (`docker compose up -d --build`).

```powershell
cd apps/web; npm install; npm start          # desarrollo: http://127.0.0.1:4200
docker compose up -d --build panel-web       # nginx: http://127.0.0.1:8088
powershell -ExecutionPolicy Bypass -File scripts/demo-inspeccion.ps1   # cuentas y datos de demostración
docker compose exec inspection-service node dist/geolab/sembrar.js     # geobase simulada
```

Las cuentas de demostración están en los parámetros de `scripts/demo-inspeccion.ps1`.

## Pruebas

```powershell
cd apps/web; npm test; npx ng build
```

## Mapa

Trabaja sobre la geobase simulada de Machala; los demás cantones salen «sin datos», con los controles deshabilitados.

- **Colorear por:** focos por km², huevos totales u ovitrampas con focos. El periodo de los filtros le afecta; el filtro de huevos y el de barrio, no.
- **Símbolos:** focos (rombo) y ovitrampas (círculo) siempre encima, con tamaño según los huevos. Los cortes los entrega `GET /api/notificaciones/umbrales`. Las viviendas vienen apagadas y se dibujan desde zoom 16.
- **Filtros:** capas, barrio, rango de huevos y fechas; se aplican en el servidor.
- **Herramientas:** ficha del barrio (solo agregados), radio de intervención de 200 m con exportación CSV y ovitrampas cercanas. Cada una tiene también un camino desde listas y botones, sin usar el mapa.

**«Con focos» no es «positiva».** En las alertas, una ovitrampa positiva es una inspección con huevos; en el mapa, «ovitrampas con focos» cuenta las de la geobase simulada con al menos un foco en el periodo.

Mapa base, privacidad y exportación: [docs/MAPA.md](../../docs/MAPA.md).

## Sesión y roles

- Entran SUPERVISOR y ADMIN; TECNICO y CIUDADANO ven «Sin acceso» y su token se descarta. El backend aplica las mismas reglas (403).
- El token vive solo en memoria: recargar pide entrar otra vez. Avisa 2 minutos antes de vencer.

## Configuración

`public/config.json` (desarrollo; `tiles` es opcional y por defecto usa Stadia) o variables del contenedor (`TILES_URL_CLARO`, `TILES_URL_OSCURO`, `TILES_ORIGIN`, `TILES_ATRIBUCION`, `GATEWAY_HOST`). Sin claves en estos archivos. Los cantones del mapa están en `src/app/config/cantones.ts`.

## Límites conocidos

- Detrás de nginx todos los navegadores comparten el límite de peticiones del gateway.
- En desarrollo, la primera vez que se abre el mapa Vite puede recargar la página (y pedir entrar otra vez).
- En desarrollo, al guardar cambios del mapa la recarga en caliente lo deja en blanco hasta recargar la página.
- En pantallas estrechas los nombres de barrio aparecen al acercar (zoom 13); antes solo se ven el color y la leyenda, o la ficha al tocar.
