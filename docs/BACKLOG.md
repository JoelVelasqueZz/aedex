# Pendientes

- [ ] **Antes de hacer público el repositorio:** quitar o parametrizar (por ejemplo, desde `.env`) las contraseñas de las cuentas de demostración de `scripts/demo-inspeccion.ps1`. Ya están en la historia de git, así que quitarlas del archivo no las borra de commits anteriores: hay que dejar de usarlas o reescribir la historia antes de publicar.
- [x] **Cierre de la fase 4:** actualizar `CLAUDE.md` y `docs/PROGRESO.md`.

## Panel web

- [ ] **Prioridad alta:** línea de tiempo semanal con histograma en el mapa.
- [ ] Paleta de comandos (Ctrl K).
- [ ] Cierre por inactividad: que mover el ratón cuente como actividad, con límite de frecuencia, para que la sesión no se cierre mientras se proyectan las Alertas.
- [ ] Cierre por inactividad: al hacer clic en el fondo del diálogo el foco sale de él; corregirlo para que Escape y Tab sigan funcionando.
- [ ] Fase 4c: cambiar contraseña y ver las sesiones activas desde Ajustes (requiere auth-service).

## Fase 4c (requiere backend)

Lo que Ajustes, Alertas e Inspecciones no pueden hacer solo con el panel:

- [ ] Cambiar contraseña.
- [ ] Sesiones activas, con opción de revocar.
- [ ] 2FA.
- [ ] Registro de actividad propio y, para ADMIN, el de todos.
- [ ] Exportar y eliminar mis datos.
- [ ] `GET /api/notificaciones`: filtros `regla`, `desde`, `hasta` y varias severidades a la vez (hoy tipo y fechas se filtran en el navegador sobre las 1.000 más recientes).
- [ ] `GET /api/inspecciones`: parámetro `orden` (fecha, tipo, huevos, zona); hoy solo por fecha descendente.

## Extras (sin implementar, por orden de prioridad)

1. Refresh token rotativo
2. 2FA (TOTP y aprobación con número)
3. Login con Google
4. Módulo ciudadano
5. Cambiar contraseña
6. Bloqueo con huella o PIN
7. ~~Cerrar por inactividad~~ Hecho en el panel (A1, IamCris0; PR 1)
8. Eliminar cuenta
9. Idioma
10. Sesiones activas
11. Registro de auditoría

## ml-service: activación de modelos (pendiente, requiere permiso)

Visto el 21/12/2026 en una instalación nueva: se activó un modelo entrenado antes de cargar las gacetas, con El Oro `SIN_DATOS`, y el siguiente, que sí lo pronosticaba, quedó «guardado sin activar». `mejora` (`servicios/ms7-ml/app/entrenamiento.py`) compara solo las filas compartidas y no mira cuántas provincias tienen pronóstico. Mientras no se corrija, seguir el orden de carga de [DESPLIEGUE.md](DESPLIEGUE.md) y comprobar con `scripts/verificar-pronostico.sh`.
