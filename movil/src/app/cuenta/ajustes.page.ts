import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { ActionSheetController, AlertController, IonContent, IonIcon, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, bookOutline, cameraOutline, checkmarkCircleOutline, cloudOfflineOutline, contrastOutline, documentTextOutline, downloadOutline, flaskOutline, helpCircleOutline, imageOutline, informationCircleOutline, keyOutline, libraryOutline, locationOutline, logOutOutline, mailOutline, mapOutline, moonOutline, notificationsOutline, openOutline, paperPlaneOutline, personOutline, phonePortraitOutline, scanOutline, serverOutline, shieldCheckmarkOutline, speedometerOutline, sunnyOutline, swapVerticalOutline, syncOutline, timeOutline, trashOutline, wifiOutline } from 'ionicons/icons';
import { ColaInspecciones } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { UiAvatar, UiBanner, UiBoton, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta, type OpcionSegmento } from '../ui';
import { FUENTES, LICENCIAS, VERSION_APP } from '../core/acerca';
import { Ajustes } from '../core/ajustes';
import { Avisos } from '../core/avisos';
import { DatosLocales } from '../core/datos-locales';
import { filasDiagnostico } from '../core/diagnostico';
import { Demo, OpcionDemo } from '../core/demo/demo';
import { Simulado } from '../core/simulado';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Permisos, TEXTO_PERMISO } from '../core/permisos';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Tema } from '../core/tema';
import { ApiReportes } from '../ciudadano/api-reportes';
import { pedirCanton } from '../ciudadano/elegir-canton';
import { entregarTexto } from '../core/archivo';
import { CantonServicio } from '../core/canton';
import { ConfigMovilServicio } from '../core/config-movil';
import { armarExportacion, nombreExportacion, textoBytes } from '../core/mis-datos';
import { Preferencias } from '../core/preferencias';
import { ApiCuenta, errorCuenta } from '../core/cuenta';
import { Lecturas, sinLectura } from '../core/lecturas';
import { Patio } from '../ciudadano/patio';
import { Recordatorio, resumenRecordatorio } from '../ciudadano/recordatorio';
import { RecordatorioSemanal } from '../ciudadano/recordatorio-semanal';
import { AvisoSinLectura } from '../ruta/aviso-sin-lectura';

const inspecciones = (n: number) => `${n} ${n === 1 ? 'inspección' : 'inspecciones'}`;

const TONO_PERMISO: Record<string, 'ok' | 'peligro'> = { 'vt-chip--bajo': 'ok', 'vt-chip--critico': 'peligro' };

const ROLES: Record<string, string> = { TECNICO: 'Técnico de campo', SUPERVISOR: 'Supervisión', ADMIN: 'Administración', CIUDADANO: 'Ciudadanía' };

/** Cuenta y preferencias del teléfono. */
@Component({
  selector: 'app-ajustes',
  imports: [Aviso, IonContent, IonIcon, IonModal, RecordatorioSemanal, UiAvatar, UiBanner, UiBoton, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta],
  templateUrl: 'ajustes.page.html',
  styleUrl: 'ajustes.page.scss',
})
export class AjustesPage {
  readonly ajustes = inject(Ajustes);
  readonly tema = inject(Tema);
  readonly avisos = inject(Avisos);
  readonly demo = inject(Demo);
  readonly simulado = inject(Simulado);
  readonly permisos = inject(Permisos);
  private readonly datos = inject(DatosLocales);
  private readonly sincronizador = inject(Sincronizador);
  private readonly cola = inject(ColaInspecciones);
  private readonly red = inject(Red);
  private readonly alertas = inject(AlertController);
  private readonly hojas = inject(ActionSheetController);
  readonly preferencias = inject(Preferencias);
  readonly canton = inject(CantonServicio);
  private readonly apiReportes = inject(ApiReportes);
  private readonly configMovil = inject(ConfigMovilServicio);
  private readonly patio = inject(Patio);
  private readonly recordatorio = inject(Recordatorio);
  readonly contacto = computed(() => this.configMovil.config().contacto);
  private readonly cuentaApi = inject(ApiCuenta);
  private readonly lecturas = inject(Lecturas);
  readonly avisoLectura = inject(AvisoSinLectura);
  readonly sinPermisoAviso = signal(false);
  readonly espacio = signal('');
  readonly fuentes = signal(false);
  readonly esSupervision = computed(() => ['SUPERVISOR', 'ADMIN'].includes(this.sesion.usuario()?.rol ?? ''));
  readonly esTecnico = computed(() => this.sesion.usuario()?.rol === 'TECNICO');
  readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  readonly esCiudadano = computed(() => this.sesion.usuario()?.rol === ROL_CIUDADANO);
  readonly rol = computed(() => ROLES[this.sesion.usuario()?.rol ?? ''] ?? '');
  private alVolver?: PluginListenerHandle;

  readonly nativo = this.permisos.nativo;
  readonly listaLicencias = LICENCIAS;
  readonly listaFuentes = FUENTES;
  readonly version = VERSION_APP;
  readonly licencias = signal(false);
  readonly sinEnviar = signal(0);
  /** Lo propio que espera en la cola; supervisión no tiene esa pestaña. Vacío si no hay nada. */
  readonly enCola = signal('');
  readonly aviso = signal<{ tipo: 'ok' | 'error'; icono: string; texto: string } | null>(null);

  readonly apariencias: OpcionSegmento[] = [
    { valor: 'sistema', etiqueta: 'Sistema', icono: 'phone-portrait-outline' },
    { valor: 'claro', etiqueta: 'Claro', icono: 'sunny-outline' },
    { valor: 'oscuro', etiqueta: 'Oscuro', icono: 'moon-outline' },
  ];
  readonly tamanos: OpcionSegmento[] = [
    { valor: 'normal', etiqueta: 'Normal' },
    { valor: 'grande', etiqueta: 'Grande' },
    { valor: 'muy-grande', etiqueta: 'Muy grande' },
  ];
  readonly calidades: OpcionSegmento[] = [
    { valor: 'normal', etiqueta: 'Normal' },
    { valor: 'ahorro', etiqueta: 'Ahorro de datos' },
  ];
  readonly diasOpciones: OpcionSegmento[] = [
    { valor: '3', etiqueta: '3 días' },
    { valor: '7', etiqueta: '7 días' },
    { valor: '14', etiqueta: '14 días' },
  ];
  readonly bandejas: OpcionSegmento[] = [
    { valor: 'RECIBIDO', etiqueta: 'Nuevos' },
    { valor: 'EN_REVISION', etiqueta: 'En revisión' },
    { valor: 'POR_CORREGIR', etiqueta: 'Por corregir' },
    { valor: '', etiqueta: 'Todos' },
  ];
  readonly envios: OpcionSegmento[] = [
    { valor: 'todas', etiqueta: 'Wi-Fi y datos', icono: 'swap-vertical-outline' },
    { valor: 'wifi', etiqueta: 'Solo Wi-Fi', icono: 'wifi-outline' },
  ];

  readonly notaApariencia = computed(() =>
    this.ajustes.apariencia() === 'sistema'
      ? `Sigue al teléfono: ahora ${this.tema.actual().oscuro ? 'oscuro' : 'claro'}.`
      : 'Queda fijo aunque el teléfono cambie.',
  );
  readonly notaMovimiento = computed(() =>
    this.ajustes.reducirMovimiento() === null
      ? `Sigue al sistema (${this.tema.sistemaQuieto() ? 'reducidas' : 'normales'}).`
      : 'Sin transiciones ni animaciones.',
  );
  readonly conservadas = computed(() =>
    this.sinEnviar() === 1 ? 'La inspección sin enviar se conserva.' : `Las ${inspecciones(this.sinEnviar())} sin enviar se conservan.`,
  );
  readonly diagnostico = computed(() =>
    filasDiagnostico({
      version: VERSION_APP,
      plataforma: Capacitor.getPlatform(),
      conectado: this.red.conectado(),
      pendientes: this.sincronizador.pendientes(),
      rechazadas: this.sincronizador.rechazadas(),
      ultimoEnvio: this.sincronizador.ultimoEnvio(),
    }),
  );
  readonly vibracionDetalle = computed(
    () => (this.esCiudadano() ? 'Al guardar un reporte.' : 'Al leer una etiqueta y al guardar una inspección.') + ' La app no emite sonidos.',
  );
  readonly permisosVista = computed(() =>
    [
      { nombre: 'Cámara', icono: 'camera-outline', estado: TEXTO_PERMISO[this.permisos.camara()] },
      { nombre: 'Ubicación', icono: 'location-outline', estado: TEXTO_PERMISO[this.permisos.ubicacion()] },
    ].map((p) => ({ ...p, tono: TONO_PERMISO[p.estado.clase] ?? ('neutro' as const) })),
  );

  async cambiarEnvioAutomatico(activo: boolean): Promise<void> {
    await this.ajustes.poner('envioAutomatico', activo);
    if (activo) await this.sincronizador.sincronizar();
  }

  /** Abre el programa de correo con el contacto que publica el servidor (no se adjunta nada). */
  escribir(): void {
    const c = this.contacto().trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(c)) return;
    window.location.href = `mailto:${c}?subject=${encodeURIComponent('AEDEX ' + VERSION_APP)}`;
  }

  ir(ruta: string): void {
    void this.router.navigateByUrl(ruta);
  }

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  constructor() {
    addIcons({ alertCircleOutline, bookOutline, cameraOutline, checkmarkCircleOutline, cloudOfflineOutline, contrastOutline, documentTextOutline, downloadOutline, flaskOutline, helpCircleOutline, imageOutline, informationCircleOutline, keyOutline, libraryOutline, locationOutline, logOutOutline, mailOutline, mapOutline, moonOutline, notificationsOutline, openOutline, paperPlaneOutline, personOutline, phonePortraitOutline, scanOutline, serverOutline, shieldCheckmarkOutline, speedometerOutline, sunnyOutline, swapVerticalOutline, syncOutline, timeOutline, trashOutline, wifiOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    this.aviso.set(null);
    // Al volver de los ajustes del sistema, el permiso pudo cambiar
    if (this.nativo) this.alVolver = await App.addListener('resume', () => void this.permisos.revisar());
    await Promise.all([this.permisos.revisar(), this.contar(), this.medirEspacio()]);
  }

  async alternarAvisoSinLectura(activo: boolean): Promise<void> {
    this.sinPermisoAviso.set(false);
    if (!activo) return this.avisoLectura.desactivar();
    const dias = this.preferencias.diasSinLectura();
    const r = await this.avisoLectura.activar(sinLectura(this.lecturas.lista(), dias, new Date()).length, dias);
    this.sinPermisoAviso.set(r === 'sin-permiso');
  }

  private async pedir(header: string, message: string, inputs: { name: string; type: 'text' | 'password'; placeholder: string; attributes?: Record<string, unknown> }[], confirmar: string, peligro = false): Promise<Record<string, string> | null> {
    const alerta = await this.alertas.create({
      header,
      message,
      inputs,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: confirmar, role: peligro ? 'destructive' : 'confirm' }],
    });
    await alerta.present();
    const r = await alerta.onDidDismiss();
    return r.role === 'confirm' || r.role === 'destructive' ? ((r.data?.values ?? {}) as Record<string, string>) : null;
  }

  async cambiarNombre(): Promise<void> {
    const v = await this.pedir('Cambiar nombre', 'Así te llamamos en la app.', [{ name: 'nombre', type: 'text', placeholder: 'Tu nombre', attributes: { maxlength: 120 } }], 'Guardar');
    if (!v) return;
    const nombre = (v['nombre'] ?? '').trim();
    if (!nombre) return this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: 'Escribe un nombre.' });
    try {
      await this.cuentaApi.renombrar(nombre);
      this.aviso.set({ tipo: 'ok', icono: 'checkmark-circle-outline', texto: 'Nombre guardado.' });
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: errorCuenta(e) });
    }
  }

  async cambiarPassword(): Promise<void> {
    const v = await this.pedir('Cambiar contraseña', 'Escribe la actual y la nueva (al menos 8 caracteres).', [
      { name: 'actual', type: 'password', placeholder: 'Contraseña actual' },
      { name: 'nueva', type: 'password', placeholder: 'Contraseña nueva', attributes: { maxlength: 72 } },
    ], 'Cambiar');
    if (!v) return;
    if (!v['actual'] || (v['nueva'] ?? '').length < 8) {
      return this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: 'Escribe la contraseña actual y una nueva de al menos 8 caracteres.' });
    }
    try {
      await this.cuentaApi.cambiarPassword(v['actual'], v['nueva']);
      this.aviso.set({ tipo: 'ok', icono: 'checkmark-circle-outline', texto: 'Contraseña cambiada.' });
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: errorCuenta(e) });
    }
  }

  /** Solo ciudadanía. Pide la contraseña; borra primero los reportes y después la cuenta. */
  async eliminarCuenta(): Promise<void> {
    const v = await this.pedir(
      'Eliminar mi cuenta',
      'Se borrarán tu cuenta y todos tus reportes, con sus fotos. No se puede deshacer. Escribe tu contraseña para confirmar.',
      [{ name: 'password', type: 'password', placeholder: 'Tu contraseña' }],
      'Eliminar',
      true,
    );
    if (!v) return;
    if (!v['password']) return this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: 'Escribe tu contraseña para confirmar.' });
    try {
      await this.cuentaApi.eliminarTodo(v['password']);
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: `${errorCuenta(e)} Si algo quedó a medias, puedes repetirlo.` });
    }
  }

  async elegirCanton(): Promise<void> {
    const c = await pedirCanton(this.hojas, this.canton.elegido());
    if (c) await this.canton.elegir(c);
  }

  /** El JSON se arma en el teléfono; lo único que pide al servidor es la lista de los reportes propios. */
  async descargarMisDatos(): Promise<void> {
    const u = this.sesion.usuario();
    if (!u) return;
    this.aviso.set(null);
    try {
      const fecha = new Date();
      const reportes = this.esCiudadano() ? await this.apiReportes.mios() : null;
      if (this.esCiudadano()) {
        await Promise.all([this.patio.cargar(fecha, this.configMovil.config().elNino === 'FUERTE'), this.recordatorio.cargar()]);
      }
      const json = armarExportacion({
        version: VERSION_APP,
        fecha,
        usuario: { email: u.email, rol: u.rol },
        canton: this.canton.elegido(),
        ajustes: { apariencia: this.ajustes.apariencia(), texto: this.ajustes.texto(), contraste: this.ajustes.contraste(), reducirMovimiento: this.ajustes.reducirMovimiento(), vibracion: this.ajustes.vibracion(), envio: this.ajustes.envio(), envioAutomatico: this.ajustes.envioAutomatico() },
        preferencias: { calidadFoto: this.preferencias.calidadFoto(), noPublicarFoto: this.preferencias.noPublicarFoto(), diasSinLectura: this.preferencias.diasSinLectura(), estadoBandeja: this.preferencias.estadoBandeja(), avisoSinLectura: this.preferencias.avisoSinLectura() },
        reportes,
        sinEnviar: this.sincronizador.pendientes(),
        ...(this.esCiudadano() && { recordatorio: resumenRecordatorio(this.recordatorio.plan()), patio: this.patio.resumen() }),
      });
      const r = await entregarTexto(nombreExportacion(fecha), json);
      this.aviso.set({ tipo: 'ok', icono: 'checkmark-circle-outline', texto: r === 'descargado' ? 'Archivo descargado.' : 'Archivo listo para guardar o compartir.' });
    } catch (e) {
      if (/cancel/i.test(mensajeError(e))) return;
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: `No se pudo preparar el archivo. ${mensajeError(e)}` });
    }
  }

  private async medirEspacio(): Promise<void> {
    try {
      const { usage } = (await navigator.storage?.estimate?.()) ?? {};
      this.espacio.set(typeof usage === 'number' ? textoBytes(usage) : '');
    } catch {
      this.espacio.set('');
    }
  }

  ionViewWillLeave(): void {
    void this.alVolver?.remove();
  }

  async abrirNotificaciones(): Promise<void> {
    try {
      await this.permisos.abrirAjustesDeNotificaciones();
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: mensajeError(e) });
    }
  }

  async abrirSistema(): Promise<void> {
    try {
      await this.permisos.abrirAjustesDelSistema();
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle-outline', texto: mensajeError(e) });
    }
  }

  async cambiarDemo(opcion: OpcionDemo, valor: boolean): Promise<void> {
    await this.demo.poner(opcion, valor);
    // Al «recuperar la señal» se envía lo que esperaba
    if (opcion === 'sinSenal' && !valor) await this.sincronizador.sincronizar();
  }

  /** Nunca borra la cola: si hay inspecciones sin enviar, lo dice con su número. */
  async borrarDatos(): Promise<void> {
    await this.contar();
    const n = this.sinEnviar();
    const conservadas = !n ? '' : n === 1 ? ' La inspección sin enviar no se borra.' : ` Las ${inspecciones(n)} sin enviar no se borran.`;
    const alerta = await this.alertas.create({
      header: 'Borrar datos guardados',
      message:
        'Se borrarán la ruta y los nombres de zona descargados, y las marcas de «Visitada» de lo ya enviado. ' +
        `Necesitarás señal para volver a descargar la ruta.${conservadas}`,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Borrar', role: 'destructive' }],
    });
    await alerta.present();
    if ((await alerta.onDidDismiss()).role !== 'destructive') return;
    await this.datos.borrarCacheYEnviados();
    this.aviso.set({ tipo: 'ok', icono: 'checkmark-circle-outline', texto: `Datos borrados.${conservadas}` });
  }

  private async contar(): Promise<void> {
    this.sinEnviar.set((await this.datos.resumen()).sinEnviar);
    const usuario = this.sesion.usuario()?.id;
    if (!this.esSupervision() || !usuario) return this.enCola.set('');
    const n = (await this.sincronizador.propias()).length;
    const b = (await this.cola.borradores(usuario)).length;
    this.enCola.set([n && `${n} sin enviar`, b && `${b} ${b === 1 ? 'borrador' : 'borradores'}`].filter(Boolean).join(' · '));
  }
}
