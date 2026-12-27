# Privacidad: de dónde sale cada afirmación

El aviso público está en `https://aedex.app/privacidad` (sin sesión) y en la app, en «Más», «Aviso de privacidad». El texto vive en un solo archivo, copiado idéntico en [web](../web/src/app/features/privacidad/privacidad.textos.ts) y [movil](../movil/src/app/cuenta/privacidad.textos.ts); `web/test/privacidad.test.mjs` falla si se diferencian.

- **Vigente desde:** 26 de diciembre de 2026. Al cambiar el aviso, cambiar también esta fecha y `VIGENCIA`.
- **Contacto:** velajoel2005@gmail.com. Es público a propósito.
- **No es un texto legal:** no lo ha revisado un abogado y no afirma que se siga ninguna norma.

## Base técnica

| Lo que dice el aviso | Dónde se comprueba |
|---|---|
| Nombre, correo y contraseña como resumen | `auth_db.usuario` (`password_hash`, BCrypt). Sin caducidad |
| De Google: identificador, correo y nombre | `usuario.google_sub` y `GoogleService`. El token se comprueba y se descarta; la foto de perfil no se lee |
| Reporte: tipo, fecha, cantón, ubicación a unos 100 m, foto sin metadatos | `reportes_ciudadanos` y `fotos_reportes` (ms3) |
| Quien revisa no ve quién reportó | `salidaRevision` no lleva el autor |
| Participación, 365 días, con un código | HyperLogLog `activos:ciudadanos:{semana}`; el id entra con HMAC |
| Inspecciones, sin plazo | `inspecciones` (ms3) |
| Instalaciones, mientras exista la ovitrampa | `movimiento_objeto` (ms2) |
| Parroquias asignadas a cada técnico, quién y cuándo | `asignaciones` (ms3): `_id` es el número del técnico, sin nombre. No caduca ni se borra con la cuenta. Cada cambio se anota en `auditoria` (`asignacion.cambiada`), 90 días |
| Quién vio una foto o cambió algo, 90 días | `auditoria`, índice TTL de `creado_en` |
| Verificación en dos pasos: clave cifrada y códigos que no se pueden leer | `segundo_factor` (AES-256-GCM) y `segundo_factor_codigo` (HMAC-SHA256); se borran en cascada con la cuenta |
| Registro de la verificación, 90 días, sin IP | `segundo_factor_registro`: usuario, quién lo hizo, evento y hora. Lo vencido se borra al anotar uno nuevo (`AlmacenSegundoFactor.anotar`) |
| Intentos fallidos de código, hasta 24 horas | Redis `auth:2fa:*` (auth-service) |
| Reportes por cuenta e IP, 2 días | Redis `reportes:u:*` y `reportes:ip:*` |
| La portada sin sesión solo muestra agregados | `/api/publico/*`: niveles (nunca cifras) y mínimo de 5 ovitrampas por parroquia (`ms3 …/publico/niveles.ts`); casos de toda la provincia (ms6). El mapa es un SVG propio, sin proveedor de mapas que vea la IP |
| Peticiones por IP, 1 minuto | Redis `ratelimit:*` (gateway) |
| IP al abrir la web, hasta que el registro rota | Registro de accesos de nginx (`panel-web`): anota `X-Forwarded-For`. En producción, 3 archivos de 10 MB. Caddy y el gateway no registran la IP |
| Copias: 14 días y hasta 7 más; las 7 últimas en el servidor | [DESPLIEGUE.md](DESPLIEGUE.md), paso 10. El respaldo es manual, así que las del servidor no tienen fecha fija |
| La IP puede quedar más tiempo en los archivos internos | AOF y RDB de Redis: [ARQUITECTURA.md](ARQUITECTURA.md), «Privacidad: IP e id de usuario en el disco» |
| Azure, en Estados Unidos | Región West US 3 |
| En el navegador: sesión, ajustes, lo sin enviar y mapas, en ese navegador; sin cookies | `localStorage`, IndexedDB `vectortrack` y Cache Storage (`teselas` y la copia de la app). El proxy no reenvía cookies |
| IP al abrir la app en el navegador | Registro de accesos de nginx (`app-web`), igual que el del panel |
| Google ve la IP al cargar el botón | `https://accounts.google.com/gsi/client`; solo se descarga si hay `GOOGLE_CLIENT_ID`. En Android el botón es propio y Google solo interviene al tocarlo |

## Foto de un reporte

- `publicar_foto: false` se guarda en el reporte y **no** oculta la foto a SUPERVISOR ni ADMIN (`GET /api/inspecciones/revision/:id/foto`). Hoy solo esos dos roles pueden abrirla; el aviso dice «equipo técnico y de supervisión», que es más amplio.
- Cada vez que alguien abre una foto queda un registro en `auditoria` (`reporte.foto_vista`), sin nombre de la persona que reportó.
- Los reportes anteriores a este cambio no tienen `publicar_foto`: se tratan como «sin preferencia» y tampoco se publican.

## Pendiente: accesos del equipo a reportes asignados (Fase B, sin implementar)

Si se implementa la asignación de reportes a técnicos ([fase-b/ASIGNACION.md](fase-b/ASIGNACION.md)), cada vez que un técnico ve la ubicación de un reporte asignado o su foto, queda un registro en `auditoria` con su identificador, los reportes y la hora, sin coordenadas, sin nota y sin el nombre de la persona que reportó.

**Conservación (decisión B6):** ese registro dura **90 días**, lo mismo que el resto de `auditoria`. No se crea otra colección con más plazo.

Texto propuesto para quien reporta, cuando exista:

> El equipo técnico solo ve la ubicación aproximada (unos 100 m) de los reportes que le asignan, nunca tu nombre ni tu correo, y cada vez que la consulta queda un registro durante 90 días. La foto solo la ve si no marcaste **No publicar mi foto**.

Esto **cambia** el aviso actual: hay que corregir los dos textos juntos cuando se implemente.
