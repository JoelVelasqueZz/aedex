# Borrador de textos de privacidad (para revisión)

Borrador para el hito H6. No es asesoría legal ni cita artículos de la LOPDP: hay que revisarlo con quien corresponda antes de publicarlo.

## Foto de un reporte (ya implementado en ms3, H5a)

Texto propuesto para la pantalla de privacidad y para el paso de la foto al reportar:

> La foto de tu reporte la ve el equipo técnico y de supervisión de AEDEX, para comprobar el criadero. No mostramos tu nombre ni tu correo junto a la foto.
>
> Si activas **No publicar mi foto**, la foto sigue siendo visible para el equipo técnico y de supervisión, porque la necesitan para revisar el reporte. Lo que cambia es que nunca se usará en ningún lugar público (por ejemplo, un informe o una página abierta).
>
> Puedes anular un reporte mientras no se haya atendido: se borra su foto y deja de contar. Puedes borrar todos tus reportes, o tu cuenta, cuando quieras. El registro anulado se conserva, sin foto, hasta que borres todos tus reportes o tu cuenta.

Cómo está en el servidor:

- `publicar_foto: false` se guarda en el reporte y **no** oculta la foto a SUPERVISOR ni ADMIN (`GET /api/inspecciones/revision/:id/foto`).
- Cada vez que alguien de supervisión abre una foto queda un registro en `auditoria` (`reporte.foto_vista`), sin nombre de la persona que reportó.
- Los reportes anteriores a este cambio no tienen `publicar_foto`: se tratan como «sin preferencia» y tampoco se publican.

## Registro de accesos del equipo (Fase B, propuesta, sin implementar)

Si se implementa la asignación de reportes a técnicos ([fase-b/ASIGNACION.md](fase-b/ASIGNACION.md)), cada vez que un técnico ve la ubicación de un reporte asignado o su foto, queda un registro en `auditoria` con su identificador, los reportes y la hora, sin coordenadas, sin nota y sin el nombre de la persona que reportó.

**Conservación (decisión B6):** ese registro dura **90 días**, lo mismo que el resto de `auditoria` (índice TTL de `creado_en`). No se crea otra colección con más plazo; un acceso de hace más de 90 días ya no se puede consultar.

Texto propuesto para quien reporta, cuando exista:

> El equipo técnico solo ve la ubicación aproximada (unos 100 m) de los reportes que le asignan, nunca tu nombre ni tu correo, y cada vez que la consulta queda un registro durante 90 días. La foto solo la ve si no marcaste **No publicar mi foto**.

Esto **cambia** el texto de arriba: hoy el «equipo técnico» ve la foto aunque se haya marcado «No publicar mi foto» (el servidor solo lo comprueba para supervisión). Hay que corregir ambos textos juntos cuando se implemente.

## Ubicación del equipo al instalar ovitrampas (ya implementado)

Al instalar o reubicar una ovitrampa, tag-service guarda el punto GPS, su precisión, la hora y el identificador de la cuenta que lo hizo. Lo ven supervisión y administración en el historial. No hay plazo de borrado: el historial se conserva mientras exista la ovitrampa.

Texto propuesto para el equipo:

> Cuando instalas o mueves una ovitrampa, guardamos su ubicación, la hora y tu cuenta, para saber dónde está y quién la colocó. Lo ve supervisión. No seguimos tu ubicación en otro momento.
