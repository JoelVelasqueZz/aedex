# Tareas del equipo

Lista de trabajo para quienes colaboran en el repositorio. Cada tarea es independiente de las demás, para que se puedan hacer a la vez sin pisarse. El detalle de lo ya hecho está en [PROGRESO.md](PROGRESO.md) y lo pendiente en [BACKLOG.md](BACKLOG.md).

## Dónde va el proyecto

- **Hecho:** docker-compose (MongoDB, Redis, PostgreSQL), `auth-service`, `tag-service`, `inspection-service`, `notification-service`, `api-gateway`, `epi-service`, `datos-service`, `ml-service`, el panel web (`web`) y la app de campo (`movil`).
- **Falta:** que el APK use NFC de verdad (hoy solo existe la interfaz). También la fase 6 de la arquitectura: mediciones, observabilidad y CI.

## Cómo trabajar

1. Una rama por tarea, con el nombre `usuario/tarea` (por ejemplo `iamcris0/cierre-inactividad`), y un pull request a `main` por tarea.
2. Antes de abrir el PR: las pruebas del proyecto que tocaste en verde, y la tarea explicada en la descripción (qué cambia y cómo probarlo).
3. Pruebas primero: cada tarea trae sus pruebas.
4. No subir `.env`, contraseñas, tokens ni datos reales de personas. Todo dato de prueba se declara simulado.
5. No cambiar decisiones de [ARQUITECTURA.md](ARQUITECTURA.md) ni tocar servicios que la tarea no menciona.
6. Hook de git, una vez por clon: `git config core.hooksPath .githooks`.

## IamCris0: desarrollo de funciones

Primero las del nivel A: se hacen **sin Docker, sin bases de datos y sin ejecutar ningún servicio**, solo con Node y pruebas automáticas. El panel se prueba con `cd web; npm ci; npm test`.

### Nivel A: solo en local

- [x] **A1. Cerrar sesión por inactividad (panel web).** Tras N minutos sin actividad, avisar y cerrar la sesión; un diálogo permite seguir. Está en el [BACKLOG](BACKLOG.md) (extra 7). Archivos: `web/src/app/core/sesion.ts` y el aviso de la barra (`shell/`). Pruebas con reloj simulado (`vi.useFakeTimers`), como las del aviso de vencimiento que ya existe. Hecho cuando: pruebas en verde y el tiempo es una constante fácil de cambiar. **Hecha por IamCris0** (PR 1, 20/12/2026); mejoras pendientes en el [BACKLOG](BACKLOG.md).
- [ ] **A2. Paleta de comandos Ctrl K (panel web).** Abre un buscador para ir a una pantalla (Resumen, Mapa, Inspecciones, Alertas, Ajustes), cambiar el tema o cerrar sesión; respeta el rol (Usuarios solo ADMIN). Está en el [BACKLOG](BACKLOG.md). Componente nuevo en `web/src/app/ui/`, conectado en `shell/`. Debe usarse con teclado y con lector de pantalla (`role="dialog"`, foco atrapado, Escape cierra). Hecho cuando: pruebas en verde y se respetan las reglas de [DISENO.md](DISENO.md) (escala de espacios y letra, un solo acento).
- [ ] **A3. Bloqueo con PIN (app móvil).** PIN de 4 a 6 dígitos que se pide al volver a abrir la app; guardar solo un hash (no el PIN) y bloquear tras varios intentos fallidos. Está en el [BACKLOG](BACKLOG.md) (extra 6; la huella queda para después). Archivos nuevos en `movil/src/app/core/` y una opción en la pantalla de Ajustes. Pruebas con Vitest. Hecho cuando: el PIN nunca aparece en el almacenamiento ni en registros, y hay pruebas de los intentos fallidos.
- [ ] **A4. Pruebas faltantes.** Ver qué archivos de `web` y `movil` tienen poca cobertura (por ejemplo, las páginas de la app móvil, que casi no tienen specs) y añadir pruebas sin cambiar el comportamiento. Es buena tarea para conocer el código.

### Nivel B: con el sistema completo en su equipo

Requieren Docker Desktop y `docker compose up -d --build` (**un solo comando levanta todo**; los puertos ya están definidos en `docker-compose.yml`). La primera vez tarda en construir, y hace falta copiar `.env.example` como `.env`. Conviene hacerlas después de las del nivel A.

- [ ] **B1. Línea de tiempo semanal con histograma en el mapa (panel web, prioridad alta).** Un control bajo el mapa que muestra los focos por semana y filtra el mapa al elegir un rango. Usa `GET /api/geolab/geojson?capas=focos` y las fechas de los focos; la agrupación por semana ya existe en `features/resumen/resumen-datos.ts` y `core/semana.ts`. Detalle del mapa en [MAPA.md](MAPA.md).
- [ ] **B2. Cambiar contraseña (backend y panel).** Endpoint en `auth-service` (Java; compilar y probar en contenedores, ver `CLAUDE.md`) y formulario en Ajustes del panel. Es la primera tarea de la fase 4c; se acuerda antes de empezar porque toca dos servicios.

## Cristian3007: diseño de la app móvil y del panel web

- [ ] Mejorar la apariencia sin cambiar el comportamiento. Las reglas están en [DISENO.md](DISENO.md): un solo acento, escala de letra y espacios en `tokens.css`, severidad con texto, forma y color, y contraste AA en claro y oscuro. `npm test` del panel comprueba varias de esas reglas.
- Para no chocar con las tareas A1 a A3, conviene ponerse de acuerdo antes de tocar `shell/` (panel) o las páginas de Ajustes (móvil), que usan las dos partes.

## jeanzambranocarlin2610-maker: NFC

- [ ] Conseguir las etiquetas NFC (por ejemplo NTAG213 o NTAG215) y un teléfono Android con NFC.
- [ ] Grabar en cada etiqueta la misma URL que lleva el QR (formato en `movil/src/app/etiquetas/url.ts`).
- [ ] Conectar la lectura: implementar `disponible()` y `leer()` en `CanalNfc`, en `movil/src/app/etiquetas/canales.ts`. Necesita compilar el APK (guía en el [README de la app](../movil/README.md)).

## Joel: las fases siguientes

- [x] `epi-service` (Java): indicadores de ovitrampas con aggregation pipelines, alimentado por eventos de Redis Streams (casos y clima quedaron en `datos-service`).
- [x] `ml-service` (Python): pronóstico con línea base.
- [ ] Revisar los pull requests del equipo antes de unirlos a `main`.
