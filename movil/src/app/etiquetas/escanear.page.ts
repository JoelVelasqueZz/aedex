import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { AlertController, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkOutline, chevronDown, qrCodeOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { PermisoDenegado, camaraNegada } from '../componentes/permiso-denegado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { esInstalacion } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Demo } from '../core/demo/demo';
import { ROLES_SUPERVISION } from '../core/guards';
import { mensajeError } from '../core/mensajes';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { ApiInstalacion, Verificacion } from '../instalacion/api-instalacion';
import { CANALES_LECTURA, CanalLectura, Lectura, canalesDisponibles } from './canales';
import { MENSAJE_FORMATO_ANTERIOR, esFormatoAnterior, parsearUrlEtiqueta } from './url';
import { vibrarLectura } from '../inspeccion/tacto';
import { UiBoton, UiCampo } from '../ui';

/** El servidor no llegó a contestar (o el gateway no lo alcanza): se sigue como sin señal. */
const sinRespuesta = (e: unknown): boolean =>
  e instanceof HttpErrorResponse ? [0, 502, 503, 504].includes(e.status) : (e as { name?: string } | null)?.name === 'TimeoutError';

@Component({
  selector: 'app-escanear',
  imports: [Aviso, PermisoDenegado, RotuloDemo, FormsModule, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiBoton, UiCampo],
  templateUrl: 'escanear.page.html',
  styleUrl: 'escanear.page.scss',
})
export class EscanearPage {
  private readonly registrados = inject(CANALES_LECTURA);
  private readonly router = inject(Router);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private readonly trampas = inject(Trampas);
  private readonly api = inject(ApiInstalacion);
  private readonly sincronizador = inject(Sincronizador);
  private readonly red = inject(Red);
  private readonly sesion = inject(Sesion);
  private readonly demo = inject(Demo);
  private readonly alertas = inject(AlertController);
  private readonly supervision = computed(() => ROLES_SUPERVISION.includes(this.sesion.usuario()?.rol ?? ''));
  private lectura?: AbortController;
  private ultimo?: CanalLectura;

  readonly nativo = Capacitor.isNativePlatform();
  readonly canales = signal<CanalLectura[]>([]);
  readonly leyendo = signal(false);
  private readonly leido = signal(false);
  /** Preguntando al servidor por la etiqueta leída. */
  readonly consultando = signal(false);
  /** Lo que se sabe de la etiqueta cuando no hay pantalla que abrir. */
  readonly aviso = signal<{ tipo: 'error' | 'neutro'; texto: string; accion: '' | 'Corregir' | 'Ver cola' } | null>(null);
  /** Supervisión llega desde «Más»; el técnico, desde su barra. */
  readonly volver = computed(() => (this.supervision() ? '/ajustes' : '/ruta'));
  readonly manual = signal(false);
  readonly error = signal('');
  /** La dirección escrita a mano no sirve: se dice junto a su campo. */
  readonly errorUrl = signal('');
  /** Señal breve de que el código se leyó: no retrasa lo que sigue y se apaga si no hay pantalla que abrir. */
  readonly confirmado = computed(() => this.leido() && !this.aviso() && !this.error());
  readonly frase = computed(() => {
    if (this.consultando()) return this.confirmado() ? 'Código leído. Comprobando la ovitrampa…' : 'Comprobando la ovitrampa…';
    if (this.confirmado()) return 'Código leído';
    return this.leyendo() ? 'Pon el código dentro del marco' : 'Busca el código QR en la ovitrampa';
  });
  /** La cámara está bloqueada: en vez de un aviso, la tarjeta que lleva a los ajustes. */
  readonly camaraBloqueada = signal(false);
  /** Solo los fallos de lectura se pueden reintentar con el mismo canal. */
  readonly reintentable = signal(false);
  url = '';

  constructor() {
    addIcons({ checkmarkOutline, chevronDown, qrCodeOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    this.error.set('');
    this.aviso.set(null);
    this.camaraBloqueada.set(false);
    this.leido.set(false);
    this.errorUrl.set('');
    this.url = '';
    this.manual.set(false);
    this.canales.set(await canalesDisponibles(this.registrados));
  }

  ionViewWillLeave(): void {
    this.cancelar();
  }

  async leer(canal: CanalLectura): Promise<void> {
    this.error.set('');
    this.aviso.set(null);
    this.ultimo = canal;
    this.manual.set(false); // el visor vuelve a ocupar su sitio
    this.camaraBloqueada.set(false);
    this.leido.set(false);
    this.lectura = new AbortController();
    this.leyendo.set(true);
    try {
      const leida = await canal.leer({ video: this.video().nativeElement, señal: this.lectura.signal });
      if (leida) {
        this.leido.set(true);
        void vibrarLectura();
        await this.abrir(leida);
      }
    } catch (e) {
      this.reintentable.set(true);
      if (camaraNegada(e)) this.camaraBloqueada.set(true);
      else this.error.set(mensajeError(e));
    } finally {
      this.leyendo.set(false);
    }
  }

  reintentar(): void {
    if (this.ultimo) void this.leer(this.ultimo);
  }

  cancelar(): void {
    this.lectura?.abort();
  }

  async usarUrl(): Promise<void> {
    const etiqueta = parsearUrlEtiqueta(this.url);
    if (!etiqueta) {
      return this.errorUrl.set(esFormatoAnterior(this.url) ? MENSAJE_FORMATO_ANTERIOR : 'Esa dirección no es de una etiqueta. Cópiala completa, con la parte que sigue a «?\u2060s=».');
    }
    this.errorUrl.set('');
    this.error.set('');
    this.leido.set(false);
    // Es el contenido del QR escrito a mano, así que cuenta como canal QR
    try {
      await this.abrir({ ...etiqueta, canal: 'QR' });
    } catch (e) {
      this.reintentable.set(false);
      this.error.set(mensajeError(e));
    }
  }

  verCola(): void {
    void this.router.navigateByUrl('/pendientes');
  }

  /** La primera lectura instala la trampa y las siguientes abren su inspección. */
  private async abrir(l: Lectura): Promise<void> {
    this.aviso.set(null);
    // Mientras no llegue, el servidor no conoce la ubicación y rechazaría la inspección
    const instalacion = (await this.sincronizador.propias()).find((p) => esInstalacion(p.datos) && p.datos.objeto_id === l.objetoId);
    if (instalacion) {
      return this.aviso.set(
        instalacion.estado === 'rechazada'
          ? { tipo: 'error', texto: 'La instalación de esta ovitrampa fue rechazada.', accion: 'Corregir' }
          : { tipo: 'neutro', texto: 'Falta enviar la instalación. Después podrás inspeccionarla.', accion: 'Ver cola' },
      );
    }
    if (await this.trampas.buscar(l.objetoId)) return this.inspeccionar(l);

    const r = await this.consultar(l);
    if (!r) return this.sinRed(l);
    if (!r.valida || !r.objeto) return this.aviso.set({ tipo: 'neutro', texto: 'Etiqueta no válida o retirada. Avisa a supervisión.', accion: '' });
    const nombre = r.objeto.nombre ?? undefined;
    if (r.objeto.estado === 'SIN_INSTALAR') {
      if (this.supervision()) {
        return this.aviso.set({ tipo: 'neutro', texto: `${nombre ?? 'Esta ovitrampa'} está sin instalar. La instala el personal técnico al escanearla en su sitio.`, accion: '' });
      }
      return this.instalar(l, nombre);
    }
    if (r.objeto.estado !== 'ACTIVO') {
      return this.aviso.set({ tipo: 'neutro', texto: `${nombre ?? 'Esta ovitrampa'} está fuera de servicio.`, accion: '' });
    }
    await this.trampas.recordar(r.objeto);
    await this.inspeccionar(l);
  }

  /** null si no hay forma de preguntar ahora. */
  private async consultar({ objetoId, firma }: Lectura): Promise<Verificacion | null> {
    if (!(await this.red.comprobar())) return null;
    this.consultando.set(true);
    try {
      return await this.api.verificar(objetoId, firma);
    } catch (e) {
      if (sinRespuesta(e)) return null;
      throw e;
    } finally {
      this.consultando.set(false);
    }
  }

  private async sinRed(l: Lectura): Promise<void> {
    if (this.supervision()) return this.inspeccionar(l);
    const alerta = await this.alertas.create({
      header: 'Sin conexión',
      message: 'Esta ovitrampa no está en tu ruta. ¿La acabas de colocar aquí?',
      buttons: [
        { text: 'Sí, instalarla', role: 'instalar' },
        { text: 'No, inspeccionarla', role: 'inspeccionar' },
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await alerta.present();
    const { role } = await alerta.onDidDismiss();
    if (role === 'instalar') return this.instalar(l);
    if (role === 'inspeccionar') return this.inspeccionar(l);
    this.leido.set(false);
  }

  private async instalar({ objetoId, firma }: Lectura, nombre?: string): Promise<void> {
    if (this.demo.datos()) {
      return this.aviso.set({ tipo: 'neutro', texto: 'Con los datos de demostración no se instalan ovitrampas. Apágalos en «Más».', accion: '' });
    }
    await this.router.navigate(['/instalacion', objetoId], { queryParams: { firma, nombre } });
  }

  private async inspeccionar({ objetoId, firma, canal }: Lectura): Promise<void> {
    await this.router.navigate(['/inspeccion', objetoId], { queryParams: { canal, firma } });
  }
}
