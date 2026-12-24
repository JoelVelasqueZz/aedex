import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ActionSheetController, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowUndoOutline, checkmarkCircleOutline, arrowBackOutline, closeCircleOutline, createOutline, eyeOutline } from 'ionicons/icons';
import { ComoLlegarBloque } from '../componentes/como-llegar';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { mensajeError } from '../core/mensajes';
import { EstadoReporte, EstadoRevision, MotivoReporte, TEXTO_ESTADO } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiSkeleton } from '../ui';
import { ApiRevision } from './api-revision';
import { Bandeja } from './bandeja';
import { Accion, ETIQUETA_MOTIVO, ReporteRevision, accionesDe, nombreTipoRevision, textoEspera } from './revision';

/** Un reporte: foto, datos sin nombre de quien reportó y los cambios de estado posibles. */
@Component({
  selector: 'app-detalle-revision',
  imports: [ComoLlegarBloque, DatePipe, EtiquetaSimulado, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiBanner, UiBoton, UiSkeleton],
  styles: `
    h1, p, dl { margin: 0; }
    h1 { font-size: var(--letra-titulo); line-height: 1.15; }
    .cabeza { display: grid; gap: var(--espacio-1); }
    .estado { display: flex; flex-wrap: wrap; gap: var(--espacio-2) var(--espacio-3); align-items: center; }
    .ver { position: relative; display: block; width: 100%; padding: 0; border: 0; border-radius: var(--radio-l); overflow: hidden; background: var(--neutro-fondo); }
    .foto { display: block; width: 100%; height: 160px; object-fit: cover; }
    .entera .foto { height: auto; max-height: 70vh; object-fit: contain; }
    .ver span { position: absolute; inset: auto var(--espacio-2) var(--espacio-2) auto; padding: var(--espacio-1) var(--espacio-3); border-radius: var(--radio-s);
      background: var(--superficie); color: var(--titulo); font-size: var(--letra-detalle); }
    .acciones { display: grid; gap: var(--espacio-2); }
    .otras { display: flex; flex-wrap: wrap; justify-content: center; }
    .otras button { padding-inline: var(--espacio-1); }
    :host-context(.vt-texto-muy-grande) .otras { flex-direction: column; align-items: center; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button data-volver aria-label="Volver a la bandeja" (click)="volver()"><ion-icon slot="icon-only" name="arrow-back-outline" /></ion-button>
        </ion-buttons>
        <ion-title>{{ r() ? tipo() : 'Reporte' }}</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (r(); as r) {
          @if (aviso(); as a) { <ui-banner [tono]="a.tono" role="status">{{ a.texto }}</ui-banner> }

          <header class="cabeza">
            <p class="ui-texto ui-suave">{{ r.canton ?? 'Cantón sin dato' }}, {{ r.creado_en | date: 'dd/MM/yyyy HH:mm' }} ({{ espera() }})</p>
            <p class="estado ui-texto"><strong>{{ estadoTexto() }}</strong>@if (motivoTexto()) {<span class="ui-suave">{{ motivoTexto() }}</span>}@if (r.simulado) {<app-etiqueta-simulado />}</p>
          </header>

          @if (r.tiene_foto) {
            @if (foto()) {
              <button type="button" class="ver" [class.entera]="entera()" [attr.aria-pressed]="entera()" aria-label="Ver la foto completa" (click)="entera.set(!entera())">
                <img class="foto" [src]="foto()" alt="Foto que subió la persona al reportar el criadero" />
                <span aria-hidden="true">{{ entera() ? 'Reducir' : 'Ver completa' }}</span>
              </button>
            } @else if (fotoError()) {
              <ui-banner tono="alerta">No se pudo cargar la foto.
                <button uiBoton variante="texto" type="button" (click)="cargarFoto()">Reintentar</button>
              </ui-banner>
            } @else {
              <ui-skeleton alto="160px" />
            }
          }

          @if (r.ubicacion_aproximada) {
            <ui-banner tono="alerta">La ubicación no vino del GPS: es la última que tenía el teléfono o el centro del cantón. Conviene confirmarla antes de enviar a alguien.</ui-banner>
          }
          @if (r.estado !== 'ANULADO') {
            <app-como-llegar [destino]="r.ubicacion" [aproximada]="!!r.ubicacion_aproximada" [decimales]="3" rotulo="Ubicación aproximada (unos 100 m)" />
          }

          @if (acciones().length) {
            <div class="acciones">
              @for (a of acciones().slice(0, 1); track a.estado) {
                <button uiBoton principal type="button" [disabled]="enviando()" (click)="aplicar(a)"><ion-icon [name]="a.icono" aria-hidden="true" />{{ a.etiqueta }}</button>
              }
              <div class="otras">
                @for (a of acciones().slice(1); track a.estado) {
                  <button uiBoton variante="texto" type="button" [disabled]="enviando()" (click)="aplicar(a)">{{ a.etiqueta }}</button>
                }
              </div>
            </div>
          } @else if (r.estado === 'ANULADO') {
            <ui-banner tono="info">La persona anuló este reporte: ya no cuenta y su foto se borró.</ui-banner>
          } @else {
            <ui-banner tono="info">Este reporte ya está cerrado y no cambia más.</ui-banner>
          }
          @if (r.publicar_foto === false) {
            <p class="ui-texto ui-suave">Esta persona pidió no publicar su foto. El equipo de revisión sí puede verla; no se usará en nada público.</p>
          }

        } @else {
          <ui-banner tono="alerta">Este reporte ya no está abierto. Vuelve a la bandeja y elige otro.
            <button uiBoton variante="texto" type="button" (click)="volver()">Ir a la bandeja</button>
          </ui-banner>
        }
      </div>
    </ion-content>
  `,
})
export class DetalleRevisionPage implements OnDestroy {
  private readonly bandeja = inject(Bandeja);
  private readonly api = inject(ApiRevision);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly hojas = inject(ActionSheetController);

  readonly r = computed(() => {
    const abierto = this.bandeja.abierto();
    return abierto && abierto.id === this.ruta.snapshot.paramMap.get('id') ? abierto : null;
  });
  readonly foto = signal('');
  readonly entera = signal(false);
  readonly fotoError = signal(false);
  readonly enviando = signal(false);
  readonly aviso = signal<{ tono: 'ok' | 'error' | 'alerta'; texto: string } | null>(null);

  readonly estadoTexto = computed(() => TEXTO_ESTADO[this.r()!.estado]);
  readonly tipo = computed(() => nombreTipoRevision(this.r()!.tipo_criadero));
  readonly espera = computed(() => textoEspera(this.r()!.creado_en, new Date()));
  readonly motivoTexto = computed(() => (this.r()?.motivo ? ETIQUETA_MOTIVO[this.r()!.motivo!] : ''));
  readonly acciones = computed(() => accionesDe(this.r()!.estado));

  constructor() {
    addIcons({ arrowUndoOutline, checkmarkCircleOutline, arrowBackOutline, closeCircleOutline, createOutline, eyeOutline });
  }

  ionViewWillEnter(): void {
    this.aviso.set(null);
    if (this.r()?.tiene_foto && !this.foto()) void this.cargarFoto();
  }

  async cargarFoto(): Promise<void> {
    const r = this.r();
    if (!r) return;
    this.fotoError.set(false);
    try {
      this.foto.set(URL.createObjectURL(await this.api.foto(r.id)));
    } catch {
      this.fotoError.set(true);
    }
  }

  ngOnDestroy(): void {
    if (this.foto()) URL.revokeObjectURL(this.foto());
  }

  volver(): void {
    void this.router.navigateByUrl('/revision');
  }

  /** Si el cambio pide motivo, se elige de la lista cerrada; no hay texto libre. */
  async aplicar(a: Accion): Promise<void> {
    if (!a.motivos.length) return this.enviar(a.estado);
    const hoja = await this.hojas.create({
      header: `${a.etiqueta}: elige el motivo`,
      buttons: [
        ...a.motivos.map((m) => ({ text: ETIQUETA_MOTIVO[m], handler: () => void this.enviar(a.estado, m) })),
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await hoja.present();
  }

  private async enviar(estado: EstadoRevision, motivo?: MotivoReporte): Promise<void> {
    const actual = this.r();
    if (!actual || this.enviando()) return;
    this.enviando.set(true);
    this.aviso.set(null);
    try {
      const nuevo = await this.api.cambiar(actual.id, {
        estado_esperado: actual.estado, estado, ...(motivo && { motivo }), ...(actual.version && { version: actual.version }),
      });
      this.poner(nuevo);
      this.aviso.set({ tono: 'ok', texto: `Listo: ahora está «${TEXTO_ESTADO[nuevo.estado]}».` });
    } catch (e) {
      const cuerpo = e instanceof HttpErrorResponse ? (e.error as { estado_actual?: EstadoReporte; reporte?: ReporteRevision } | null) : null;
      if (e instanceof HttpErrorResponse && e.status === 409 && cuerpo?.reporte) {
        // Quien reportó lo cambió mientras se miraba: se revisa la versión nueva
        this.poner(cuerpo.reporte);
        this.aviso.set({ tono: 'alerta', texto: 'La persona cambió este reporte; revísalo de nuevo. No se guardó nada.' });
      } else if (e instanceof HttpErrorResponse && e.status === 409 && cuerpo?.estado_actual === 'ANULADO') {
        this.poner({ ...actual, estado: 'ANULADO', tiene_foto: false, motivo: undefined });
        this.aviso.set({ tono: 'alerta', texto: 'La persona anuló este reporte. No se guardó nada.' });
      } else if (e instanceof HttpErrorResponse && e.status === 409 && cuerpo?.estado_actual) {
        // Otra persona se adelantó: se muestra lo que ella dejó, sin pisarlo
        this.poner({ ...actual, estado: cuerpo.estado_actual });
        this.aviso.set({ tono: 'alerta', texto: `Otra persona ya cambió este reporte: ahora está «${TEXTO_ESTADO[cuerpo.estado_actual]}». No se pisó nada.` });
      } else {
        this.aviso.set({ tono: 'error', texto: `No se pudo cambiar el estado. ${mensajeError(e)}` });
      }
    } finally {
      this.enviando.set(false);
    }
  }

  /** Deja a la vista lo que hay ahora; la foto se vuelve a pedir si pudo cambiar. */
  private poner(r: ReporteRevision): void {
    const antes = this.r();
    this.bandeja.actualizar(r);
    this.bandeja.abierto.set(r);
    if (this.foto() && (!r.tiene_foto || antes?.version !== r.version)) {
      URL.revokeObjectURL(this.foto());
      this.foto.set('');
      if (r.tiene_foto) void this.cargarFoto();
    }
  }
}
