# Probar la app móvil en un teléfono Android

Lista para quien reciba el APK de depuración. Todo es en datos de demostración o de prueba; la app no da diagnóstico ni consejo médico.

## Antes

1. Stack levantado en la PC (`docker compose up -d`), con ml-service ya reentrenado (unos 3 minutos tras arrancar).
2. Teléfono con *Depuración por USB*, conectado. Instalar y conectar con el gateway (ver [movil/README.md](../movil/README.md#instalarlo-y-conectarlo-con-el-backend)): `adb install -r …app-debug.apk` y `adb reverse tcp:8080 tcp:8080` (se repite cada vez que se desconecta el cable).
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
- [ ] Más → Avisos: activar «Ovitrampas sin lectura»; al abrir Hoy se programa el aviso de las 8:00.

## Supervisión

- [ ] Entrar con la cuenta de supervisor: abre en **Revisión** (3 pestañas).
- [ ] Abrir un reporte nuevo, ver la foto, pasarlo a «En revisión» y luego a «Atendido» con motivo.
- [ ] Descartar pide un motivo de la lista. Con dos teléfonos sobre el mismo reporte, el segundo ve «Otra persona ya cambió este reporte» y no lo pisa.
- [ ] Métricas: sin revisar >48 h, últimos 14 días, cantones, índice de ovitrampas con «Simulado».

## Lo que solo se comprueba aquí (no en el navegador)

Cámara nativa, Keystore del token (`capacitor-secure-storage-plugin`), notificaciones locales, vibración, menú de compartir, «Solo Wi-Fi», botón atrás del hardware y barra de estado.

Cualquier falla: anotar pantalla, hora y el código corto del mensaje (por ejemplo `E-12`).
