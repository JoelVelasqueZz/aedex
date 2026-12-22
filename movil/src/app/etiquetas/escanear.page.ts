import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDown, qrCodeOutline, radioOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { PermisoDenegado, camaraNegada } from '../componentes/permiso-denegado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { mensajeError } from '../core/mensajes';
import { CANALES_LECTURA, CanalLectura, Lectura, canalesDisponibles } from './canales';
import { MENSAJE_FORMATO_ANTERIOR, esFormatoAnterior, parsearUrlEtiqueta } from './url';
import { vibrarLectura } from '../inspeccion/tacto';

@Component({
  selector: 'app-escanear',
  imports: [Aviso, PermisoDenegado, RotuloDemo, FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonTitle, IonToolbar],
  templateUrl: 'escanear.page.html',
  styleUrl: 'escanear.page.scss',
})
export class EscanearPage {
  private readonly registrados = inject(CANALES_LECTURA);
  private readonly router = inject(Router);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');
  private lectura?: AbortController;
  private ultimo?: CanalLectura;

  readonly nativo = Capacitor.isNativePlatform();
  readonly canales = signal<CanalLectura[]>([]);
  /** Mientras NFC no esté conectado se explica en una tarjeta; al conectarlo sale como botón. */
  readonly sinNfc = computed(() => !this.canales().some((c) => c.canal === 'NFC'));
  readonly leyendo = signal(false);
  readonly manual = signal(false);
  readonly error = signal('');
  /** La cámara está bloqueada: en vez de un aviso, la tarjeta que lleva a los ajustes. */
  readonly camaraBloqueada = signal(false);
  /** Solo los fallos de lectura se pueden reintentar con el mismo canal. */
  readonly reintentable = signal(false);
  url = '';

  constructor() {
    addIcons({ chevronDown, qrCodeOutline, radioOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    this.error.set('');
    this.camaraBloqueada.set(false);
    this.url = '';
    this.manual.set(false);
    this.canales.set(await canalesDisponibles(this.registrados));
  }

  ionViewWillLeave(): void {
    this.cancelar();
  }

  async leer(canal: CanalLectura): Promise<void> {
    this.error.set('');
    this.ultimo = canal;
    this.lectura = new AbortController();
    this.leyendo.set(true);
    try {
      const leida = await canal.leer({ video: this.video().nativeElement, señal: this.lectura.signal });
      if (leida) {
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
      this.reintentable.set(false);
      return this.error.set(esFormatoAnterior(this.url) ? MENSAJE_FORMATO_ANTERIOR : 'Esa dirección no es de una etiqueta. Cópiala completa, con la parte que sigue a «?\u2060s=».');
    }
    this.error.set('');
    // Es el contenido del QR escrito a mano, así que cuenta como canal QR
    await this.abrir({ ...etiqueta, canal: 'QR' });
  }

  private async abrir({ objetoId, firma, canal }: Lectura): Promise<void> {
    await this.router.navigate(['/inspeccion', objetoId], { queryParams: { canal, firma } });
  }
}
