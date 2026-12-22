# Fase B: asignación de reportes a técnicos y confirmación de visita en campo

**Estado: solo diseño y estimación. No hay código ni cambios de esquema.** Escrito el 21/12/2026 sobre la rama `feature/movil-fase-a`. Cualquier cambio de esquema, validador o regla del gateway que salga de aquí necesita OK explícito antes de hacerse.

## 1. Qué cambia y por qué

Hoy «Atendido / Visitado por el equipo» es solo una etiqueta que escribe supervisión al revisar un reporte ciudadano. Nadie comprueba que alguien fue al sitio. El flujo propuesto:

1. Supervisión revisa un reporte y lo **asigna a un técnico**.
2. El técnico lo ve en «Hoy» como tarea, con «Cómo llegar» (ya hecho en la Fase A).
3. En el sitio marca **«Visitado»** con un resultado de una lista cerrada y una nota corta opcional (la foto solo en la versión completa). La app registra su ubicación y la hora, y **avisa sin bloquear** si está lejos del punto del reporte, sobre todo si la ubicación del reporte es aproximada.
4. La confirmación del técnico pasa el reporte a **Atendido**. Supervisión solo cierra o descarta lo que el técnico ya confirmó.

## 2. Decisiones ya tomadas

| Id | Decisión |
|---|---|
| B1 | El técnico trabaja con la ubicación de **~100 m** que ya existe, más «Cómo llegar». **No se guarda el punto exacto.** No cambia la promesa de privacidad del reporte. |
| B2 | Supervisión **sí puede cerrar sin visita**, con el motivo «Resuelto por el hogar». |
| B3 | El estado **CERRADO** existe solo en la versión completa. En la reducida el cierre es una marca interna (`revision.verificada_en`). |
| B4 | Ruta nueva en ms1: `GET /api/auth/users?rol=TECNICO`, para SUPERVISOR y ADMIN, que devuelve **solo `id` y `nombre`**. |
| B5 | «Lejos» = **más de 150 m** con GPS y **más de 1 km** con ubicación aproximada. |
| B6 | Bastan los **90 días** del TTL de `auditoria` para el registro de accesos. Queda dicho en [BORRADOR-PRIVACIDAD.md](../BORRADOR-PRIVACIDAD.md). |
| B7 | El técnico elige un **resultado de lista cerrada** («Criadero eliminado», «Tratado», «No encontrado», «Sin acceso») y puede añadir una **nota opcional corta**. |

Consecuencia de B1 con B5: el punto del reporte ya está redondeado a 3 decimales, así que puede estar a unos 80 m del lugar real. Los 150 m dejan margen para ese error y para la imprecisión del GPS; por eso el aviso de «lejos» **nunca bloquea**.

## 3. Máquina de estados (versión completa)

Estados nuevos: **`ASIGNADO`** y **`CERRADO`**. `ATENDIDO` deja de ser final. Hoy: RECIBIDO, EN_REVISION, ATENDIDO, DESCARTADO, POR_CORREGIR (`servicios/ms3-inspecciones/src/dominio.ts`, copiado en `movil/src/app/revision/revision.ts`).

| Desde | Hacia | Quién | Condición |
|---|---|---|---|
| RECIBIDO, EN_REVISION | ASIGNADO | Supervisión | Lleva `tecnico_id` |
| POR_CORREGIR | ASIGNADO | Supervisión | Ídem |
| RECIBIDO, EN_REVISION, POR_CORREGIR | CERRADO | Supervisión | Solo con el motivo `RESUELTO_POR_EL_HOGAR` (B2) |
| RECIBIDO, EN_REVISION, POR_CORREGIR | DESCARTADO, POR_CORREGIR, EN_REVISION, RECIBIDO | Supervisión | Como hoy, con motivo de la lista donde corresponde |
| ASIGNADO | ASIGNADO (reasignar) | Supervisión | Lleva `tecnico_esperado`; 409 si otra persona ya reasignó |
| ASIGNADO | EN_REVISION (quitar la asignación) | Supervisión | |
| ASIGNADO | **ATENDIDO** | **Solo el técnico asignado** | Confirmación de visita |
| ATENDIDO | CERRADO | Supervisión | Sin motivo |
| ATENDIDO | DESCARTADO | Supervisión | Con motivo de la lista |
| ATENDIDO | ASIGNADO («Pedir otra visita») | Supervisión | Con `tecnico_id`; la visita anterior queda en el historial |
| CERRADO, DESCARTADO | (final) | | |

- Supervisión **ya no marca ATENDIDO a mano**. El motivo `VISITADO` deja de ofrecerse a supervisión, pero el valor se conserva en el validador porque hay reportes que ya lo tienen.
- **Compatibilidad hacia atrás:** los reportes ATENDIDO de hoy no tienen `visita`. Se muestran como «Atendido (sin visita registrada)» y supervisión puede cerrarlos. No se migra nada.
- **Texto para la ciudadanía:** ASIGNADO = «Asignado al equipo»; ATENDIDO = «El equipo visitó el lugar» (no dice que el criadero se eliminó: con «No encontrado» o «Sin acceso» sería falso); CERRADO = «Cerrado». La persona nunca ve quién visitó, la nota, el resultado, la foto de la visita ni el GPS del técnico.
- **A comprobar antes de publicar:** qué hace hoy una app ya instalada con un estado que no conoce (`TEXTO_ESTADO`, `mis-reportes.page.ts`). Si falla, hay que publicar primero una versión que trate un estado desconocido como «En revisión».

## 4. Datos nuevos en ms3 (`reportes_ciudadanos`, todos opcionales)

```
asignacion?: { tecnico_id: string, asignado_por: string, asignado_en: date }

visita?: {
  id: string,                      // UUID creado en el teléfono: clave de idempotencia
  tecnico_id: string,
  resultado: 'CRIADERO_ELIMINADO' | 'TRATADO' | 'NO_ENCONTRADO' | 'SIN_ACCESO',
  nota?: string,                   // 280 caracteres como máximo
  en: date,                        // hora del teléfono
  recibido_en: date,               // hora del servidor
  gps?: Point, precision_m?: number, distancia_m?: number,
  lejos: bool, capturada_offline: bool,
  foto?: objectId                  // solo versión completa; bucket «fotos_visitas», sin EXIF
}

revision.historial[].tecnico_id?: string      // al asignar, reasignar o quitar
revision.verificada_en? / verificada_por?     // solo versión reducida: la marca interna de cierre
```

- **Validador** (`src/mongo/esquema.ts`): se suman `ASIGNADO` (y `CERRADO` en la completa) a los estados, los subobjetos con `additionalProperties: false` y los motivos nuevos. Como todo es opcional, los documentos de hoy siguen siendo válidos. `revision` ya tiene `additionalProperties: false`, así que `verificada_en` y `verificada_por` hay que declararlos.
- **Respaldo antes de aplicar:** `mongodump` de `reportes_ciudadanos` y `auditoria` en `docker-data/respaldos/` (fuera de git). El validador se aplica con `collMod` al arrancar ms3; un error en el esquema tumba el servicio.
- **Prueba de compatibilidad:** un documento de cada forma anterior (sin `revision`, con `revision`, con `ubicacion_aproximada`) se valida contra el esquema nuevo.
- **Índice:** `{ 'asignacion.tecnico_id': 1, 'revision.estado': 1, 'asignacion.asignado_en': -1 }` para «mis tareas».

## 5. Rutas nuevas

**ms3, supervisión** (prefijo que ya existe, `/api/inspecciones/revision`, SUPERVISOR y ADMIN):

- `PATCH /:id` acepta `tecnico_id` cuando el destino es ASIGNADO. Reasignar y quitar usan el mismo PATCH con `estado_esperado` y `tecnico_esperado`; el 409 devuelve el estado y el técnico actuales.
- `GET /?estado=ASIGNADO&tecnico=…`: filtro nuevo.
- La salida suma `asignacion` y `visita` (resultado, nota, distancia y `lejos`; **sin el punto del GPS**).
- Completa: `GET /:id/visita/foto`, auditada.

**ms3, técnico** (prefijo nuevo `/api/inspecciones/tareas`, solo TECNICO):

- `GET /tareas`: los reportes asignados a quien pregunta (ASIGNADO, más los ATENDIDO de los últimos 7 días). Devuelve id, tipo, cantón, ubicación (~100 m), `ubicacion_aproximada`, `asignado_en` y `tiene_foto` (solo si `publicar_foto !== false`). **Nunca `usuario_id`.**
- `GET /tareas/:id/foto`: 404 si no está asignado a quien pregunta o si `publicar_foto === false`.
- `POST /tareas/:id/visita` (multipart; la foto solo en la completa), idempotente por `visita.id`:
  - 201 la primera vez y 200 si se reenvía el mismo id.
  - 404 si no está asignado a quien envía (no revela que existe).
  - 409 si se reasignó o ya no está ASIGNADO.
  - 400 si la hora es de más de 5 minutos en el futuro o de más de 7 días atrás, igual que las inspecciones.
  - La distancia y `lejos` las calcula el servidor con B5.

**ms1** (B4): `GET /api/auth/users?rol=TECNICO`, solo SUPERVISOR y ADMIN, devuelve `[{ id, nombre }]` sin correo. Es la única forma de listar técnicos: hoy ms1 solo tiene `POST /api/auth/users` (ADMIN).

## 6. Reglas del gateway por rol (`servicios/ms0-gateway/src/rutas.ts`)

- Nueva, **antes** de `/api/inspecciones`: `{ prefijo: '/api/inspecciones/tareas', servicio: 'inspection', roles: ['TECNICO'], escritura: ['TECNICO'] }`. ADMIN no entra: no hace trabajo de campo.
- `/api/inspecciones/revision` no cambia (SUPERVISOR y ADMIN).
- `/api/auth/users` (GET): regla exacta `roles: ['SUPERVISOR', 'ADMIN']`, `escritura: ['ADMIN']`, como segunda barrera sobre la de ms1.
- ms3 repite el control con `@Roles`, como en H5a (doble barrera).

## 7. Pantallas de la app

**Supervisión** (`movil/src/app/revision`)

- Detalle de un reporte con RECIBIDO, EN_REVISION o POR_CORREGIR: «Asignar a un técnico» abre una hoja con la lista de ms1. Sin conexión queda desactivado y lo dice.
- Con ASIGNADO: «Asignado a <nombre> · hace 3 h», «Reasignar» y «Quitar asignación».
- Con ATENDIDO: tarjeta «Visita» con la hora, el resultado, el chip «Confirmada sin conexión», la distancia (con «a 420 m del punto del reporte» si quedó lejos) y la nota. Debajo, «Cerrar», «Descartar» y «Pedir otra visita».
- Bandeja: filtros «Asignados» y «Por cerrar». Métricas: los estados nuevos y «sin asignar hace más de 48 h».

**Técnico**

- «Hoy»: sección «Reportes asignados (n)» sobre las ovitrampas, guardada en el teléfono para trabajar sin señal.
- Pantalla «Tarea» (nueva): tipo, cantón, la foto de la persona solo si está permitida, el bloque «Cómo llegar» con su aviso de ubicación aproximada, y «Marcar visitado».
- «Marcar visitado» abre una hoja con el resultado (cuatro opciones, obligatorio) y la nota (opcional, con «No escribas nombres ni datos de personas»). Mide el GPS y, si queda lejos, avisa sin bloquear: «Estás a 420 m del punto del reporte. La ubicación del reporte es aproximada: confirma con el vecindario.» Confirmar la manda a la cola.
- Cola: las visitas son un tipo más, con «Corregir» o «Descartar» si el servidor las rechaza.

**Ciudadanía:** solo los textos de estado nuevos en «Mis reportes».

## 8. Sin conexión: cola y sin duplicados

- Se usa la cola de IndexedDB que ya comparten inspecciones y reportes (`movil/src/app/cola/cola.ts`), con un tipo nuevo `visita`.
- El UUID de la visita se crea **al tocar «Marcar visitado»** y no cambia en los reintentos. El servidor responde 200 a un reenvío, así que reintentar no crea duplicados.
- La tarea se marca «Visitado · por enviar» en el teléfono al instante, como `core/visitas.ts` hace con las trampas.
- Si el servidor responde 409 (se reasignó), la visita queda «Rechazada: el reporte se reasignó» y el servidor deja el intento en `auditoria` (`visita.rechazada`, con la distancia y sin la nota).
- La lista de tareas guardada solo contiene las de ese técnico y se borra al cerrar sesión.
- Prueba de jornada, como `cola/jornada-offline.spec.ts`: marcar sin conexión, cerrar la app, reabrir y sincronizar dos veces da **una sola** visita.

## 9. Auditoría

Todo va a `auditoria` (TTL de 90 días), sin texto libre y sin coordenadas:

- `reporte.asignado`, `reporte.reasignado`, `reporte.asignacion_quitada`: quién, a qué técnico, `de` y `a`.
- `tarea.ubicacion_vista`: el técnico, los ids de los reportes y la hora, cada vez que baja la lista o abre una tarea. Es el **registro de acceso**.
- `tarea.foto_vista` y, en la completa, `reporte.visita_foto_vista`.
- `reporte.visitado`: resultado, distancia, `lejos` y `capturada_offline`, **sin la nota**.
- `visita.rechazada`, `reporte.cerrado`, `reporte.descartado` y `reporte.verificado` (la marca de la versión reducida).

## 10. LOPDP

- **El técnico solo ve la ubicación (~100 m) de los reportes asignados a él**, y cada acceso queda registrado. El filtro va en la consulta de MongoDB, no en la app. Un técnico que pide un reporte ajeno recibe 404.
- **La foto de la persona solo se ve si `publicar_foto` no es `false`.** Cambia lo que hoy dice [BORRADOR-PRIVACIDAD.md](../BORRADOR-PRIVACIDAD.md), donde el «equipo técnico» ve la foto aunque la persona haya marcado «No publicar mi foto»; ese texto hay que corregirlo cuando se implemente.
- **El GPS del técnico** al marcar es un dato personal del trabajador: sirve solo para comprobar la visita. Supervisión ve la distancia y `lejos`, no el punto; el punto queda en la base.
- **La nota** es texto libre y alguien podría escribir datos de vecinos: límite de 280 caracteres, aviso «No escribas nombres ni datos de personas» y solo la ve supervisión. El resultado es una lista cerrada.
- **Conservación (B6):** el registro de accesos dura 90 días, lo que ya dura `auditoria`. No hace falta otra colección.
- La ciudadanía no ve quién fue ni el resultado de la visita.
- Hay que añadir a [BORRADOR-PRIVACIDAD.md](../BORRADOR-PRIVACIDAD.md) la asignación y lo que ve el técnico (la parte de conservación ya está escrita).

## 11. Riesgos

- Apps ya instaladas que no conocen los estados nuevos (ver el punto «A comprobar» de la sección 3).
- **Pruebas existentes que dicen «ATENDIDO es final» y habrá que cambiar, con aviso y con el antes y el después:** `movil/src/app/revision/revision.spec.ts` («lo que espera una corrección solo se cierra, y lo cerrado no cambia» y «las transiciones coinciden con las del servidor»), `servicios/ms3-inspecciones/test/revision.e2e-spec.ts` y quizá `servicios/ms0-gateway/test/roles-revision.e2e-spec.ts`. En la versión reducida solo cambia que aparece ASIGNADO.
- `collMod` al arrancar ms3: un esquema mal hecho tumba el servicio. Se prueba con Testcontainers y se hace el respaldo antes.
- Carreras entre reasignar y confirmar sin conexión: las resuelven el estado esperado y el 409, y el intento queda auditado.
- La hora del teléfono puede estar mal: se guardan `en` (teléfono) y `recibido_en` (servidor).
- Los avisos de «lejos» pueden ser falsos con una ubicación de ~100 m. Por eso avisan y no bloquean, con dos umbrales (B5).
- Con «No encontrado» o «Sin acceso» el reporte pasa a ATENDIDO igual. En la completa, «Pedir otra visita» lo resuelve; **en la reducida no hay forma de volver a visitar** (ver la sección 14).
- ms1 es Java y sus pruebas corren en contenedor: suma un servicio más a la tanda.
- Con 90 días de `auditoria`, un acceso de hace más tiempo ya no se puede consultar.

## 12. Pruebas necesarias

- **ms3 (Testcontainers):** cada transición nueva y cada una prohibida; solo el técnico asignado confirma (otro técnico: 404; supervisión no puede marcar ATENDIDO); idempotencia (201 y luego 200); reasignación durante la visita (409 y auditoría); `publicar_foto: false` oculta la foto al técnico; la salida nunca trae `usuario_id`; el registro de acceso se escribe; los documentos anteriores siguen siendo válidos con el validador nuevo; resultado fuera de la lista y nota de más de 280 caracteres, rechazados.
- **ms0:** `/api/inspecciones/tareas` da 403 a CIUDADANO, SUPERVISOR y ADMIN y deja pasar a TECNICO; `GET /api/auth/users` da 403 a TECNICO y CIUDADANO.
- **ms1:** la lista de técnicos solo para SUPERVISOR y ADMIN, solo con `id` y `nombre`.
- **App:** la máquina de estados del cliente igual a la del servidor; asignar, reasignar y cerrar; tareas en «Hoy»; aviso de «lejos» que no bloquea; cola con el tipo `visita` y jornada sin conexión sin duplicados; estado desconocido en ciudadanía.
- **Teléfono:** recorrido con dos cuentas (supervisor y técnico), sin conexión de verdad con `adb reverse --remove-all`.

## 13. Estimación, versión completa

Días de trabajo, con pruebas.

| Hito | Contenido | Esfuerzo |
|---|---|---|
| B-H1 | ms3: dominio, validador, índice, rutas de supervisión y técnico, idempotencia, auditoría y pruebas (con respaldo previo) | 2 días |
| B-H2 | ms1: lista de técnicos; gateway; pruebas de ms0 y ms1 | 0,5 día |
| B-H3 | App, supervisión: asignar, reasignar, ver la visita, cerrar o descartar, bandeja y métricas | 1 día |
| B-H4 | App, técnico: tareas en «Hoy», pantalla Tarea, marcar visitado, cola `visita` y jornada sin conexión | 1,5 a 2 días |
| B-H5 | Ciudadanía (textos y estado desconocido), privacidad, READMEs, PROGRESO, INFORME-BD, APK y recorrido en el teléfono | 1 día |
| **Total** | | **6 a 6,5 días** |

**Si hay poco tiempo, se puede dejar fuera, en este orden:** la foto de la visita; «Pedir otra visita»; el filtro por técnico y las métricas nuevas; reasignar (se quita y se vuelve a asignar); el estado CERRADO (queda la marca interna). **No conviene recortar:** la idempotencia y la cola sin conexión, el filtro por técnico asignado en el servidor y el registro de accesos.

## 14. Versión reducida (~3 días)

Lo mínimo que cumple el flujo de la sección 1 sin tocar la ciudadanía más que en un texto.

**Qué incluye**

- Supervisión **asigna** a un técnico (lista de ms1). **No reasigna**: para cambiar de técnico se quita la asignación (ASIGNADO → EN_REVISION) y se asigna de nuevo.
- **Solo el técnico confirma la visita**, con resultado de lista cerrada y nota corta, **sin foto**. ASIGNADO → ATENDIDO.
- **Cierre como marca interna**: supervisión marca un reporte ATENDIDO como verificado (`revision.verificada_en` y `verificada_por`). **No hay estado CERRADO**: ATENDIDO sigue siendo final para la ciudadanía.
- Supervisión sigue cerrando sin visita con «Resuelto por el hogar» (B2): igual que hoy, RECIBIDO, EN_REVISION o POR_CORREGIR → ATENDIDO, pero con ese único motivo.
- Se conservan la **idempotencia**, la **cola sin conexión**, el **filtro por técnico en el servidor**, el **registro de accesos** y el aviso de «lejos» sin bloqueo.

**Qué deja fuera**

- Reasignar, estado CERRADO, «Pedir otra visita», descartar después de la visita, foto de la visita, filtro de la bandeja por técnico y métricas nuevas.
- **Límite que hay que aceptar:** con «No encontrado» o «Sin acceso» el reporte queda ATENDIDO y no se puede volver a visitar. Una salida, si se quiere: que esos dos resultados dejen la tarea en ASIGNADO y la visita registrada en el historial. Es una decisión de comportamiento que no está tomada.

**Cambios técnicos:** ms3 (`asignacion`, `visita`, `verificada_*`, estado ASIGNADO, rutas de tareas y verificación, auditoría); ms1 (lista de técnicos); gateway (dos reglas); app (asignar, tareas en «Hoy», pantalla Tarea, cola `visita`, texto «Asignado al equipo»).

| Hito | Esfuerzo |
|---|---|
| ms3: esquema (con respaldo), rutas, idempotencia, auditoría y pruebas | 1,5 días |
| ms1 y gateway | 0,5 día |
| App: asignar y verificar (supervisión), tareas y marcar visitado (técnico), cola sin conexión | 1 día |
| **Total** | **~3 días** |

Quedan por hacer aparte, cuando se implemente: el recorrido en el teléfono con dos cuentas y la actualización de `BORRADOR-PRIVACIDAD.md`, `INFORME-BD.md` y los README.

## 15. Decisión pendiente

**¿Versión completa o reducida?** Se decide tras el despliegue de la Fase A. Mientras tanto, nada de esto está implementado.
