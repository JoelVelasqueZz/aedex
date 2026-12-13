import { Component, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { Network } from '@capacitor/network';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonList, IonNote,
  IonSegment, IonSegmentButton, IonSpinner, IonText, IonTextarea, IonTitle, IonToolbar, ToastController,
} from '@ionic/angular';
import { ColaInspecciones, DatosInspeccion } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { distanciaMetros } from '../core/geo';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { obtenerGps, tomarFoto } from '../inspeccion/dispositivo';
import { Borrador, Gps, validarBorrador } from '../inspeccion/formulario';

/** Cuánto se espera al envío antes de dejarlo en segundo plano. */
const ESPERA_ENVIO_MS = 10_000;

@Component({
  selector: 'app-inspeccion',
  imports: [
    FormsModule, IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonItem, IonLabel, IonList,
    IonNote, IonSegment, IonSegmentButton, IonSpinner, IonText, IonTextarea, IonTitle, IonToolbar,
  ],
  styles: `img { display: block; max-width: 100%; max-height: 40vh; margin: 8px auto; border-radius: 8px; }`,
  template: `
    <ion-header>
      <ion-toolbar color="primary">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ruta" /></ion-buttons>
        <ion-title>{{ titulo() }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <ion-list>
        <ion-item>
          <ion-label>
            <h2>{{ titulo() }}</h2>
            <ion-note>Lectura: {{ canal() === 'MANUAL' ? 'manual (sin etiqueta)' : canal() }}</ion-note>
          </ion-label>
        </ion-item>

        <ion-item>
          <ion-label>
            <h3>Ubicación</h3>
            @if (buscandoGps()) {
              <ion-spinner name="dots" />
            } @else if (gps(); as g) {
              <p>{{ g.lat.toFixed(5) }}, {{ g.lng.toFixed(5) }} (±{{ g.precision }} m)</p>
              @if (distancia() !== null) {
                <p><ion-text [color]="distancia()! > 30 ? 'danger' : 'success'">A {{ distancia() }} m de la trampa</ion-text></p>
              }
            } @else {
              <p><ion-text color="danger">{{ errorGps() || 'Sin ubicación' }}</ion-text></p>
            }
          </ion-label>
          <ion-button slot="end" fill="clear" (click)="ubicar()" [disabled]="buscandoGps()">Actualizar</ion-button>
        </ion-item>
      </ion-list>

      <div class="ion-padding-horizontal">
        <p>Estado de la trampa</p>
        <ion-segment [value]="estado()" (ionChange)="elegirEstado($event.detail.value)">
          <ion-segment-button value="CON_AGUA"><ion-label>Con agua</ion-label></ion-segment-button>
          <ion-segment-button value="SECA"><ion-label>Seca</ion-label></ion-segment-button>
        </ion-segment>
      </div>

      <ion-list>
        <ion-item>
          <ion-input label="Huevos contados" labelPlacement="stacked" type="number" min="0" inputmode="numeric" [(ngModel)]="huevos" />
        </ion-item>
        <ion-item>
          <ion-textarea label="Observaciones" labelPlacement="stacked" [autoGrow]="true" [maxlength]="1000" [(ngModel)]="observaciones" />
        </ion-item>
      </ion-list>

      <div class="ion-padding">
        @if (vistaFoto()) { <img [src]="vistaFoto()" alt="Foto de la inspección" /> }
        <ion-button expand="block" fill="outline" (click)="fotografiar()">{{ vistaFoto() ? 'Cambiar foto' : 'Tomar foto' }}</ion-button>
        @if (errores().length) {
          <ion-text color="danger">@for (e of errores(); track e) { <p role="alert">{{ e }}</p> }</ion-text>
        }
        <ion-button expand="block" (click)="guardar()" [disabled]="guardando()">
          @if (guardando()) { <ion-spinner name="dots" /> } @else { Guardar inspección }
        </ion-button>
      </div>
    </ion-content>
  `,
})
export class InspeccionPage {
  private readonly trampas = inject(Trampas);
  private readonly cola = inject(ColaInspecciones);
  private readonly sincronizador = inject(Sincronizador);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly avisos = inject(ToastController);

  // Del enlace: /inspeccion/:objetoId?canal=&firma=
  readonly objetoId = input.required<string>();
  readonly canal = input<DatosInspeccion['canal']>('MANUAL');
  readonly firma = input<string>();

  private readonly trampa = signal<Trampa | undefined>(undefined);
  readonly titulo = computed(() => nombreTrampa(this.trampa() ?? { objeto_id: this.objetoId() }));
  readonly gps = signal<Gps | undefined>(undefined);
  readonly buscandoGps = signal(false);
  readonly errorGps = signal('');
  readonly distancia = computed(() => {
    const g = this.gps();
    const t = this.trampa();
    if (!g || !t) return null;
    const [lng, lat] = t.ubicacion.coordinates;
    return Math.round(distanciaMetros(g, { lat, lng }));
  });
  readonly estado = signal<Borrador['estado']>(undefined);
  readonly vistaFoto = signal('');
  readonly errores = signal<string[]>([]);
  readonly guardando = signal(false);
  huevos: number | string | null = null;
  observaciones = '';
  private foto?: Blob;
  private id = crypto.randomUUID();

  async ionViewWillEnter(): Promise<void> {
    this.limpiar();
    this.trampa.set(await this.trampas.buscar(this.objetoId()));
    await this.ubicar();
  }

  elegirEstado(valor: unknown): void {
    this.estado.set(valor as Borrador['estado']);
  }

  async ubicar(): Promise<void> {
    this.buscandoGps.set(true);
    this.errorGps.set('');
    try {
      this.gps.set(await obtenerGps());
    } catch (e) {
      this.gps.set(undefined);
      this.errorGps.set(`No se pudo obtener la ubicación: ${mensajeError(e)}`);
    } finally {
      this.buscandoGps.set(false);
    }
  }

  async fotografiar(): Promise<void> {
    try {
      this.ponerFoto(await tomarFoto());
    } catch (e) {
      const mensaje = mensajeError(e);
      if (!/cancel/i.test(mensaje)) this.errores.set([`Foto: ${mensaje}`]);
    }
  }

  async guardar(): Promise<void> {
    const borrador: Borrador = {
      estado: this.estado(),
      huevos: this.huevos === null || this.huevos === '' ? null : Number(this.huevos),
      observaciones: this.observaciones.trim(),
      gps: this.gps(),
    };
    const errores = validarBorrador(borrador);
    this.errores.set(errores);
    const usuario = this.sesion.usuario();
    if (errores.length || !usuario) return;

    this.guardando.set(true);
    try {
      await this.encolar(borrador, usuario.id);
      await Promise.race([this.sincronizador.sincronizar(), new Promise((r) => setTimeout(r, ESPERA_ENVIO_MS))]);
      await this.informar();
    } catch (e) {
      this.errores.set([`No se pudo guardar: ${mensajeError(e)}`]);
    } finally {
      this.guardando.set(false);
    }
  }

  /** Todo pasa por la cola: con o sin señal, primero queda en el teléfono. */
  private async encolar(b: Borrador, usuario: string): Promise<void> {
    const { connected } = await Network.getStatus();
    await this.cola.agregar({
      id: this.id,
      usuario,
      nombre: this.titulo(),
      creado: Date.now(),
      datos: {
        id: this.id,
        objeto_id: this.objetoId(),
        ...(this.canal() !== 'MANUAL' && { firma: this.firma() }),
        canal: this.canal(),
        timestamp: new Date().toISOString(),
        gps: b.gps!,
        formulario: { estado: b.estado!, huevos: b.huevos!, ...(b.observaciones && { observaciones: b.observaciones }) },
        capturada_offline: !connected,
      },
      ...(this.foto && { foto: { bytes: await this.foto.arrayBuffer(), tipo: this.foto.type } }),
    });
  }

  private async informar(): Promise<void> {
    const enCola = await this.cola.buscar(this.id);
    if (enCola?.estado === 'rechazada') {
      // Rechazo inmediato: se corrige aquí mismo, sin dejarla en la cola
      await this.sincronizador.descartar(this.id);
      this.errores.set([enCola.motivo ?? 'El servidor rechazó la inspección']);
      return;
    }
    const aviso = await this.avisos.create({
      message: enCola ? 'Guardada en el teléfono. Se enviará cuando haya conexión.' : 'Inspección enviada',
      color: enCola ? 'warning' : 'success',
      duration: 4000,
    });
    await aviso.present();
    await this.router.navigateByUrl('/ruta', { replaceUrl: true });
  }

  private ponerFoto(foto?: Blob): void {
    if (this.vistaFoto()) URL.revokeObjectURL(this.vistaFoto());
    this.foto = foto;
    this.vistaFoto.set(foto ? URL.createObjectURL(foto) : '');
  }

  private limpiar(): void {
    this.id = crypto.randomUUID();
    this.huevos = null;
    this.observaciones = '';
    this.estado.set(undefined);
    this.gps.set(undefined);
    this.errores.set([]);
    this.ponerFoto(undefined);
  }
}
