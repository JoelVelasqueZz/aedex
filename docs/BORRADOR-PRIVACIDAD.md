# Borrador de textos de privacidad (para revisión)

Borrador para el hito H6. No es asesoría legal ni cita artículos de la LOPDP: hay que revisarlo con quien corresponda antes de publicarlo.

## Foto de un reporte (ya implementado en ms3, H5a)

Texto propuesto para la pantalla de privacidad y para el paso de la foto al reportar:

> La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.
>
> Si activas **No publicar mi foto**, la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).
>
> Puedes borrar un reporte, y su foto, cuando quieras desde «Mis reportes».

Cómo está en el servidor:

- `publicar_foto: false` se guarda en el reporte y **no** oculta la foto a SUPERVISOR ni ADMIN (`GET /api/inspecciones/revision/:id/foto`).
- Cada vez que alguien de supervisión abre una foto queda un registro en `auditoria` (`reporte.foto_vista`), sin nombre de la persona que reportó.
- Los reportes anteriores a este cambio no tienen `publicar_foto`: se tratan como «sin preferencia» y tampoco se publican.
