import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import type { PluginListenerHandle } from '@capacitor/core';
import { AlertController, IonContent, IonIcon, IonModal } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircle, cameraOutline, checkmarkCircle, contrastOutline, cloudOfflineOutline, documentTextOutline, flaskOutline,
  locationOutline, logOutOutline, mapOutline, moonOutline, notificationsOutline, openOutline, phonePortraitOutline, shieldCheckmarkOutline, speedometerOutline,
  sunnyOutline, swapVerticalOutline, syncOutline, timeOutline, trashOutline, wifiOutline,
} from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { Aviso } from '../componentes/aviso';
import { UiAvatar, UiBoton, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta, type OpcionSegmento } from '../ui';
import { LICENCIAS, VERSION_APP } from '../core/acerca';
import { Ajustes } from '../core/ajustes';
import { Avisos } from '../core/avisos';
import { DatosLocales } from '../core/datos-locales';
import { filasDiagnostico } from '../core/diagnostico';
import { Demo, OpcionDemo } from '../core/demo/demo';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Permisos, TEXTO_PERMISO } from '../core/permisos';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { Tema } from '../core/tema';

const inspecciones = (n: number) => `${n} ${n === 1 ? 'inspección' : 'inspecciones'}`;

const TONO_PERMISO: Record<string, 'ok' | 'peligro'> = { 'vt-chip--bajo': 'ok', 'vt-chip--critico': 'peligro' };

const ROLES: Record<string, string> = { TECNICO: 'Técnico de campo', SUPERVISOR: 'Supervisión', ADMIN: 'Administración', CIUDADANO: 'Ciudadanía' };

/** Cuenta y preferencias del teléfono. */
@Component({
  selector: 'app-ajustes',
  imports: [Aviso, IonContent, IonIcon, IonModal, UiAvatar, UiBoton, UiChip, UiFila, UiInterruptor, UiSegmentos, UiTarjeta],
  templateUrl: 'ajustes.page.html',
  styleUrl: 'ajustes.page.scss',
})
export class AjustesPage {
  readonly ajustes = inject(Ajustes);
  readonly tema = inject(Tema);
  readonly avisos = inject(Avisos);
  readonly demo = inject(Demo);
  readonly permisos = inject(Permisos);
  private readonly datos = inject(DatosLocales);
  private readonly sincronizador = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly alertas = inject(AlertController);
  readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  readonly esCiudadano = computed(() => this.sesion.usuario()?.rol === ROL_CIUDADANO);
  readonly rol = computed(() => ROLES[this.sesion.usuario()?.rol ?? ''] ?? '');
  private alVolver?: PluginListenerHandle;

  readonly nativo = this.permisos.nativo;
  readonly listaLicencias = LICENCIAS;
  readonly licencias = signal(false);
  readonly sinEnviar = signal(0);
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

  ir(ruta: string): void {
    void this.router.navigateByUrl(ruta);
  }

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }

  constructor() {
    addIcons({
      alertCircle, cameraOutline, checkmarkCircle, contrastOutline, cloudOfflineOutline, documentTextOutline, flaskOutline,
      locationOutline, logOutOutline, mapOutline, moonOutline, notificationsOutline, openOutline, phonePortraitOutline, shieldCheckmarkOutline,
      speedometerOutline, sunnyOutline, swapVerticalOutline, syncOutline, timeOutline, trashOutline, wifiOutline,
    });
  }

  async ionViewWillEnter(): Promise<void> {
    this.aviso.set(null);
    // Al volver de los ajustes del sistema, el permiso pudo cambiar
    if (this.nativo) this.alVolver = await App.addListener('resume', () => void this.permisos.revisar());
    await Promise.all([this.permisos.revisar(), this.contar()]);
  }

  ionViewWillLeave(): void {
    void this.alVolver?.remove();
  }

  async abrirSistema(): Promise<void> {
    try {
      await this.permisos.abrirAjustesDelSistema();
    } catch (e) {
      this.aviso.set({ tipo: 'error', icono: 'alert-circle', texto: mensajeError(e) });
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
    this.aviso.set({ tipo: 'ok', icono: 'checkmark-circle', texto: `Datos borrados.${conservadas}` });
  }

  private async contar(): Promise<void> {
    this.sinEnviar.set((await this.datos.resumen()).sinEnviar);
  }
}
