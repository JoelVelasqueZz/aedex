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
- [ ] Mis reportes: estado y motivo; «Corregir» en uno «Por corregir»; borrar uno y todos.
- [ ] Patio: marcar acciones; recordatorio semanal (Android: pide permiso de notificaciones; no usa alarma exacta).
- [ ] Más → Avisos: activar el recordatorio semanal (pide permiso de notificaciones) y elegir día y momento; «Estado de mis reportes» y «Cambio de semáforo» salen como «Próximamente».
- [ ] Más → Mi cuenta: cambiar nombre y contraseña; **Eliminar mi cuenta** con contraseña incorrecta (no borra nada) y con la correcta (vuelve a la entrada y la cuenta ya no entra).
- [ ] Más: tema, letra, alto contraste, animaciones, calidad de foto, «No publicar mis fotos», «Descargar mis datos» (menú de compartir).

## Técnico

- [ ] Hoy: resumen, ovitrampas sin lectura (3/7/14 días en Más), ruta por sector.
- [ ] Escanear QR con **ML Kit**; NFC queda para Fase B.
- [ ] Ficha de inspección con teclado numérico grande; guardar con vibración.
- [ ] **Modo avión + desconectar el USB**: registrar 2 inspecciones, cerrar la app, volver, reconectar y «Sincronizar ahora»: sin duplicados.
- [ ] Historial y Mapa (en Más).
- [ ] **Cómo llegar:** en la ficha de una ovitrampa (tocarla en Hoy), tarjeta «Ubicación de la ovitrampa» con el botón grande y las coordenadas debajo. Al tocarlo se abre Google Maps con la ruta hacia ese punto. «Abrir en otra app de mapas» muestra el selector de Android. Con `adb reverse --remove-all` (sin conexión) sale el aviso «Estás sin conexión…» y «Abrir igual» abre el mapa.
- [ ] Más → Avisos: activar «Ovitrampas sin lectura»; al abrir Hoy se programa el aviso de las 8:00.

## Instalación de ovitrampas

Generar antes un lote en el panel (Ovitrampas → Generar etiquetas QR) e imprimirlo al 100 %.

- [ ] La hoja: cada QR mide unos 40 mm y se lee desde el papel.
- [ ] Instalar con red; con precisión peor que 15 m dice los metros y no deja seguir.
- [ ] Instalar sin conexión (quitar el túnel), volver y sincronizar: sale una sola vez.
- [ ] Segundo escaneo: abre la inspección. Mapa y «Cómo llegar».
- [ ] Inspeccionar a más de 30 m: el servidor la rechaza.
- [ ] Supervisor: Más → Escanear ovitrampa → «Reubicar aquí»; el historial del panel muestra ambos lugares.

## Supervisión

- [ ] Entrar con la cuenta de supervisor: abre en **Revisión** (3 pestañas).
- [ ] Abrir un reporte nuevo, ver la foto, pasarlo a «En revisión» y luego a «Atendido» con motivo.
- [ ] Descartar pide un motivo de la lista. Con dos teléfonos sobre el mismo reporte, el segundo ve «Otra persona ya cambió este reporte» y no lo pisa.
- [ ] Métricas: sin revisar >48 h, últimos 14 días, cantones, índice de ovitrampas con «Simulado».
- [ ] **Cómo llegar** en el detalle de un reporte (el botón va antes de los cambios de estado, con las coordenadas de unos 100 m debajo): con un reporte con GPS abre la ruta directo; con uno de «Ubicación aproximada» sale primero «Esta ubicación es aproximada, confírmala antes de ir» con Cancelar y Continuar; sin conexión (`adb reverse --remove-all`) sale el aviso y se puede abrir igual.

## Probar sin conexión (USB y túnel)

El teléfono llega al gateway por `adb reverse tcp:8080 tcp:8080` (USB), y **el modo avión no corta ese túnel**. Para simular de verdad que no hay conexión:

1. Quita el túnel: `adb reverse --remove-all` (o desconecta el cable).
2. Haz la prueba (reportar, mirar Mis reportes, cola de pendientes).
3. Al terminar, reactívalo: `adb reverse tcp:8080 tcp:8080` y comprueba con `adb reverse --list`. Con la app abierta, los pendientes salen solos o con «Sincronizar ahora», una sola vez y sin duplicados.

Con el modo avión el GPS tampoco responde: tras unos 12 s el paso de ubicación ofrece «Usar la última ubicación» y «Elegir cantón», y el reporte se guarda en la cola marcado como «Ubicación aproximada». Al enviarse, el servidor guarda `ubicacion_aproximada: true` y supervisión ve el chip «Ubicación aproximada» en la bandeja y en el detalle del reporte.

## Orientación, avisos y franja de envío

- [ ] Girar el teléfono: la app se queda en vertical. Decisión de la Fase A; el diseño horizontal es de la Fase B.
- [ ] Recordatorio semanal: al activarlo sale el diálogo del sistema de notificaciones y **no** se abre «Alarmas y recordatorios». Si lo deniegas, la app lo explica y «Abrir ajustes» lleva a las notificaciones de AEDEX; al concederlo y volver, activar programa el recordatorio.
- [ ] Aviso de conexión: sin conexión sale **un solo** aviso compacto («Sin conexión · 1 reporte guardado»); «lo último guardado» solo en pantallas con datos (Inicio, Hoy, supervisión), no en Reportar. Se cierra con la X o deslizándolo, y vuelve si hay otro pendiente o un error de envío. Con letra Grande y Muy grande el texto se ajusta sin cortarse.
- [ ] Mis reportes sin conexión: no repite el error de carga de «Enviados» (ya lo dice el aviso de conexión).
- [ ] Franja de envío: con todo enviado y con señal no hay franja; aparece con pendientes (ciudadanía), sin señal o con error. El técnico ve un indicador con el número de pendientes en la cabecera de Hoy.
- [ ] Más → Descargar mis datos (ciudadanía): el JSON trae `recordatorio_semanal`, `mi_patio` y `publicar_foto` en cada reporte, y nada de token ni contraseña.
- [ ] Login: la gota del logo se ve entera, sin recortes.

## Lo que solo se comprueba aquí (no en el navegador)

Cámara nativa, Keystore del token (`capacitor-secure-storage-plugin`), notificaciones locales, vibración, menú de compartir, «Solo Wi-Fi», botón atrás del hardware y barra de estado.

Cualquier falla: anotar pantalla, hora y el código corto del mensaje (por ejemplo `E-12`).
