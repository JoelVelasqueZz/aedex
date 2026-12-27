# Probar la app móvil en un teléfono Android

Lista para quien reciba el APK de depuración. Todo es en datos de demostración o de prueba; la app no da diagnóstico ni consejo médico.

## Antes

1. Stack levantado en la PC (`docker compose up -d`), con ml-service ya reentrenado (unos 3 minutos tras arrancar).
2. Teléfono con *Depuración por USB*, conectado. El APK para esta lista es el **de cable**: `npm run build:usb`, `cap sync` y `gradlew assembleDebug -PaedexUsb` (el de `npm run build` apunta a producción, ver [DESPLIEGUE.md](DESPLIEGUE.md#12-la-app-del-teléfono)). Instalar y conectar con el gateway (ver [movil/README.md](../movil/README.md#instalarlo-y-conectarlo-con-el-backend)): `adb install -r …app-debug.apk` y `adb reverse tcp:8080 tcp:8080` (se repite cada vez que se desconecta el cable).
3. Cuentas de demostración: las de `scripts/demo-inspeccion.ps1` (técnico y supervisor). La de ciudadanía se crea desde «Crear cuenta» en la app.

## Ciudadanía

- [ ] Bienvenida de 3 pantallas, una sola vez.
- [ ] Inicio: semáforo, «¿Por qué este color?», rango como estimación, «Tu cantón» con SIMULADO. Sin conexión: último valor con su fecha.
- [ ] Reportar en 3 pasos: foto con la **cámara nativa**, ubicación (pide permiso), cantón opcional. El **botón atrás del teléfono** retrocede paso a paso y solo en el primero sale.
- [ ] Mis reportes: estado y motivo; «Corregir» en uno «Por corregir»; «Borrar todos mis reportes enviados».
- [ ] Ver detalle: estado, cantón, zona y foto. **Editar** (tipo, cantón, «Volver a medir», quitar la foto) y **Anular** (pide confirmación; queda «Anulado», sin foto y sin botones). En uno «Atendido» o «Descartado» no hay botones.
- [ ] Sin conexión (`adb reverse --remove-all`): en el detalle de un enviado, Editar y Anular salen apagados y dicen por qué; uno sin enviar se edita y, al volver la señal, sale ya cambiado.
- [ ] Con un teléfono en «Editar», atender el reporte desde supervisión y guardar: dice «Ya fue atendido; tu cambio no se guardó».
- [ ] Patio: marcar acciones; recordatorio semanal (Android: pide permiso de notificaciones; no usa alarma exacta).
- [ ] Más → Preferencias: activar el recordatorio semanal (pide permiso de notificaciones) y elegir día y momento. No hay filas «Próximamente».
- [ ] Más → Mi cuenta: cambiar nombre y contraseña; **Eliminar mi cuenta** con contraseña incorrecta (no borra nada) y con la correcta (vuelve a la entrada y la cuenta ya no entra).
- [ ] Más: tema, letra, alto contraste, animaciones, calidad de foto, «No publicar mis fotos», «Descargar mis datos» (menú de compartir).

## Entrar con Google

Requiere `GOOGLE_CLIENT_ID` en `.env` y el cliente OAuth de Android ([DESPLIEGUE.md](DESPLIEGUE.md#entrar-con-google)). Sin la variable, comprobar solo que el botón **no** aparece.

- [ ] «Continuar con Google» con una cuenta sin registrar: pregunta antes de crearla. «Cancelar» no crea nada.
- [ ] Al aceptar, entra como ciudadanía. «Más» no muestra «Cambiar contraseña».
- [ ] Cerrar sesión y volver a entrar: Google deja elegir la cuenta otra vez.
- [ ] Con un correo que ya tiene cuenta: pide la contraseña de AEDEX una vez; después entra de las dos formas.
- [ ] Una cuenta de técnico o supervisión unida así conserva su rol.
- [ ] Cerrar la ventana de Google sin elegir: no sale un error ni se bloquea el botón.
- [ ] «Eliminar mi cuenta» pide confirmar con Google; con **otra** cuenta de Google no borra nada.
- [ ] El correo y la contraseña siguen funcionando igual.

## Técnico

- [ ] Hoy: resumen, ovitrampas sin lectura (3/7/14 días en Más), ruta por sector.
- [ ] Escanear QR con **ML Kit**: la cámara ocupa la pantalla con un marco de guía y, al leer, dice «Código leído» y pasa a la inspección. No aparece NFC (el código se conserva para más adelante).
- [ ] Inspección: el GPS en una línea con su acción, Agua o Seca, teclado numérico grande y el error de cada campo junto al campo; guardar con vibración.
- [ ] **Modo avión + desconectar el USB**: registrar 2 inspecciones, cerrar la app, volver, reconectar y «Enviar ahora» en Cola: sin duplicados.
- [ ] Historial y Mapa (en Más).
- [ ] **Volver con el gesto de Android**: hace lo mismo que la flecha. Si hay una hoja, un diálogo o la cámara, primero los cierra; desde una inspección a medias deja el borrador; en Hoy sale de la app, sin pasar por el login.
- [ ] **Cómo llegar:** en la ficha de una ovitrampa (tocarla en Hoy), botón «Cómo llegar» con las coordenadas debajo. Al tocarlo se abre Google Maps con la ruta hacia ese punto. «Abrir en otra app de mapas» muestra el selector de Android. Con `adb reverse --remove-all` (sin conexión) sale el aviso «Estás sin conexión…» y «Abrir igual» abre el mapa.
- [ ] Más → Preferencias: activar «Avisarme de ovitrampas sin lectura»; al abrir Hoy se programa el aviso de las 8:00.

- [ ] **Mis parroquias:** Hoy y Mapa abren con las tuyas; «Ver todas» enseña el resto; escanear el QR de otra zona abre su inspección. Sin conexión sigue igual.
- [ ] **Fotos:** en el historial, las visitas con foto la enseñan en pequeño; al tocarla se amplía y el gesto de volver la cierra. Al abrir una ovitrampa ya visitada con foto sale «Tus fotos anteriores».
- [ ] **Cambio de rol:** con una cuenta de ciudadanía abierta en el teléfono, un ADMIN la pasa a técnico en Usuarios y le marca parroquias. Al cambiar de pestaña sale «Tu cuenta cambió»; al entrar de nuevo con Google salen las pestañas de técnico. Al terminar, devolverla a ciudadanía.

## Instalación de ovitrampas

Generar antes un lote en el panel (Ovitrampas → Generar etiquetas QR) e imprimirlo al 100 %.

- [ ] La hoja: cada QR mide unos 40 mm y se lee desde el papel.
- [ ] Instalar con red; la precisión sale en grande con una frase que dice qué hacer; si es peor que 15 m no deja seguir.
- [ ] Instalar sin conexión (quitar el túnel), volver y sincronizar: sale una sola vez.
- [ ] Segundo escaneo: abre la inspección. Mapa y «Cómo llegar».
- [ ] Inspeccionar a más de 30 m: el servidor la rechaza.
- [ ] Supervisor: Más → Escanear ovitrampa → «Reubicar aquí»; el historial del panel muestra ambos lugares.

## Supervisión

- [ ] Entrar con la cuenta de supervisor: abre en **Revisión** (3 pestañas).
- [ ] Abrir un reporte nuevo, ver la foto, pasarlo a «En revisión» y luego a «Atendido» con motivo.
- [ ] Anular un reporte como ciudadano: sale en el filtro «Anulados», sin foto ni acciones, y en Métricas va aparte. En el panel web, «Reportes» lo marca como «Anulado».
- [ ] Descartar pide un motivo de la lista. Con dos teléfonos sobre el mismo reporte, el segundo ve «Otra persona ya cambió este reporte» y no lo pisa.
- [ ] Métricas: sin revisar >48 h, últimos 14 días con el punto final redondo, solo los estados y tipos que tienen algo, cantones, e índice de ovitrampas con «Simulado».
- [ ] **Cómo llegar** en el detalle de un reporte (el botón va antes de los cambios de estado, con las coordenadas de unos 100 m debajo): con un reporte con GPS abre la ruta directo; con uno de «Ubicación aproximada» sale primero «Esta ubicación es aproximada, confírmala antes de ir» con Cancelar y Continuar; sin conexión (`adb reverse --remove-all`) sale el aviso y se puede abrir igual.

## Verificación en dos pasos

Requiere `SEGUNDO_FACTOR_CLAVE` en `.env` ([DESPLIEGUE.md](DESPLIEGUE.md#actualizar-a-la-verificación-en-dos-pasos)), Google o Microsoft Authenticator y la **hora automática** en el teléfono y la PC. Usar un supervisor de prueba, no la cuenta `ADMIN_EMAIL`: `demo-inspeccion.ps1` entra solo con contraseña.

- [ ] Más → Verificación en dos pasos: con una contraseña errada lo dice; con la correcta salen el QR y la clave.
- [ ] Activar **copiando la clave** en la app autenticadora del mismo teléfono (pegarla como «clave de configuración», basada en tiempo). Volver a AEDEX: la hoja sigue ahí.
- [ ] Activar en otra cuenta **escaneando el QR** desde otro teléfono o desde la pantalla de la PC.
- [ ] Los 10 códigos: copiar, descargar (menú de compartir) y no poder cerrar la hoja hasta «Ya los guardé».
- [ ] Cerrar sesión y entrar con contraseña: pide el código, teclado numérico, se puede pegar.
- [ ] Entrar con **Google**: también pide el código.
- [ ] Un código errado; cinco seguidos: dice cuántos minutos esperar. Con 15 errados en un día, dice «Espera 24 h» (dejarlo para una cuenta de prueba).
- [ ] «Usar un código de recuperación»; el mismo no sirve otra vez.
- [ ] Con `SEGUNDO_FACTOR_OBLIGATORIO=SUPERVISOR` y una cuenta sin activarla: se activa durante el ingreso, con contraseña y con Google.
- [ ] Una cuenta de técnico entra como siempre y su cola se envía igual.

## Probar sin conexión (USB y túnel)

El teléfono llega al gateway por `adb reverse tcp:8080 tcp:8080` (USB), y **el modo avión no corta ese túnel**. Para simular de verdad que no hay conexión:

1. Quita el túnel: `adb reverse --remove-all` (o desconecta el cable).
2. Haz la prueba (reportar, mirar Mis reportes, cola de pendientes).
3. Al terminar, reactívalo: `adb reverse tcp:8080 tcp:8080` y comprueba con `adb reverse --list`. Con la app abierta, los pendientes salen solos o con «Enviar ahora», una sola vez y sin duplicados.

Con el modo avión el GPS tampoco responde: tras unos 12 s el paso de ubicación ofrece «Usar la última» y «Usar el centro de mi cantón», y el reporte se guarda en la cola marcado como «Ubicación aproximada». Al enviarse, el servidor guarda `ubicacion_aproximada: true` y supervisión ve «Ubicación aproximada» en la bandeja y en el detalle del reporte.

## Orientación, avisos y franja de envío

- [ ] Girar el teléfono: la app se queda en vertical. Decisión de la Fase A; el diseño horizontal es de la Fase B.
- [ ] Recordatorio semanal: al activarlo sale el diálogo del sistema de notificaciones y **no** se abre «Alarmas y recordatorios». Si lo deniegas, la app lo explica y «Abrir ajustes» lleva a las notificaciones de AEDEX; al concederlo y volver, activar programa el recordatorio.
- [ ] Aviso de conexión: sin conexión sale **un solo** aviso compacto («Sin conexión · 1 reporte guardado»); «lo último guardado» solo en pantallas con datos (Inicio, Hoy, supervisión), no en Reportar. Se cierra con la X o deslizándolo, y vuelve si hay otro pendiente o un error de envío. Con letra Grande y Muy grande el texto se ajusta sin cortarse.
- [ ] Mis reportes sin conexión: no repite el error de carga de «Enviados» (ya lo dice el aviso de conexión).
- [ ] Franja de envío: con todo enviado y con señal no hay franja; aparece con pendientes (ciudadanía), sin señal o con error. El técnico ve el número de pendientes en la cabecera de Hoy y en la pestaña Cola. En Cola y en Mis reportes no se repite el aviso de lo rechazado: está arriba, en «Necesita tu atención».
- [ ] Más → Descargar mis datos (ciudadanía): el JSON trae `recordatorio_semanal`, `mi_patio` y `publicar_foto` en cada reporte, y nada de token ni contraseña.
- [ ] Entrada: la loma del logotipo se ve entera, sin recortes, y las curvas de nivel del fondo no estorban la lectura.

## Lo que solo se comprueba aquí (no en el navegador)

Cámara nativa, Keystore del token (`capacitor-secure-storage-plugin`), notificaciones locales, vibración, menú de compartir, «Solo Wi-Fi», botón atrás del hardware y barra de estado.

Cualquier falla: anotar pantalla, hora y el texto exacto del aviso (los avisos ya no muestran códigos).

## App en el navegador (iPhone)

En `https://app.aedex.app`, con un iPhone. Nada de esto se ha probado todavía en un iPhone real.

1. Abrir el enlace en Safari, **Compartir → Añadir a pantalla de inicio**.
2. Abrirla desde el icono: pantalla completa, sin la barra de Safari, y nada tapado arriba ni abajo.
3. Entrar con correo. Salir y probar **Continuar con Google**: debe volver dentro de la app. Si vuelve en Safari, anotarlo.
4. Hacer un reporte: foto (debe ofrecer cámara y galería), ubicación (aceptar el permiso, con «Ubicación precisa») y escribir con el teclado abierto.
5. Modo avión. Cerrar la app, abrirla y guardar otro reporte. Quitar el modo avión: debe aparecer **una sola vez** en «Mis reportes».
6. Con una cuenta de técnico: escanear un QR desde la app (no con la cámara del iPhone) y guardar una inspección junto a la ovitrampa.
7. Cambiar el iPhone a modo oscuro y revisar la barra de estado.
8. Con supervisión: entrar con la verificación en dos pasos.

Anotar modelo, versión de iOS, pantalla y el texto exacto de cualquier aviso.
