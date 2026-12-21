import { HttpErrorResponse } from '@angular/common/http';
import { DatePipe } from '@angular/common';
import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ActionSheetController, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowUndo, checkmarkCircle, chevronBack, closeCircle, create, eye } from 'ionicons/icons';
import { ComoLlegarBloque } from '../componentes/como-llegar';
import { codigoError, mensajeError } from '../core/mensajes';
import { EstadoReporte, MotivoReporte, TEXTO_ESTADO } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiChip, UiSkeleton, UiTarjeta } from '../ui';
import { ApiRevision } from './api-revision';
import { Bandeja } from './bandeja';
import { Accion, ETIQUETA_MOTIVO, accionesDe, nombreTipoRevision, textoEspera } from './revision';

const TONO = { RECIBIDO: 'neutro', EN_REVISION: 'acento', POR_CORREGIR: 'aviso', ATENDIDO: 'ok', DESCARTADO: 'neutro' } as const;

/** Un reporte: foto, datos sin nombre de quien reportó y los cambios de estado posibles. */
@Component({
  selector: 'app-detalle-revision',
  imports: [ComoLlegarBloque, DatePipe, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiBanner, UiBoton, UiChip, UiSkeleton, UiTarjeta],
  styles: `
    .foto { display: block; width: 100%; max-height: 60vh; object-fit: contain; border-radius: var(--radio-l); background: var(--neutro-fondo); }
    .marcas { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    .acciones { display: grid; gap: var(--espacio-2); }
    dl { display: grid; gap: var(--espacio-2); margin: 0; }
    dt { color: var(--suave); font-size: var(--letra-texto); }
    dd { margin: 0; color: var(--titulo); font-weight: var(--peso-etiqueta); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button aria-label="Volver a la bandeja" (click)="volver()"><ion-icon slot="icon-only" name="chevron-back" /></ion-button>
        </ion-buttons>
        <ion-title>Reporte</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (r(); as r) {
          @if (aviso(); as a) { <ui-banner [tono]="a.tono" role="status">{{ a.texto }}</ui-banner> }

          @if (r.tiene_foto) {
            @if (foto()) {
              <img class="foto" [src]="foto()" alt="Foto que subió la persona al reportar el criadero" />
            } @else if (fotoError()) {
              <ui-banner tono="alerta">No se pudo cargar la foto.
                <button uiBoton variante="texto" type="button" (click)="cargarFoto()">Reintentar</button>
              </ui-banner>
            } @else {
              <ui-skeleton alto="220px" />
            }
          }

          <ui-tarjeta>
            <div class="marcas">
              <ui-chip [tono]="tono()">{{ estadoTexto() }}</ui-chip>
              @if (r.ubicacion_aproximada) { <ui-chip tono="aviso" icono="warning">Ubicación aproximada</ui-chip> }
              @if (r.simulado) { <ui-chip tono="aviso" icono="warning">Simulado</ui-chip> }
            </div>
            <dl>
              <div><dt>Tipo de criadero</dt><dd>{{ tipo() }}</dd></div>
              <div><dt>Cantón</dt><dd>{{ r.canton ?? 'Sin dato' }}</dd></div>
              <div><dt>Reportado</dt><dd>{{ r.creado_en | date: "dd/MM/yyyy HH:mm" }} ({{ espera() }})</dd></div>
              @if (motivoTexto()) { <div><dt>Motivo</dt><dd>{{ motivoTexto() }}</dd></div> }
            </dl>
            @if (r.ubicacion_aproximada) {
              <p class="ui-texto ui-suave">La ubicación no vino del GPS: es la última que tenía el teléfono o el centro del cantón. Conviene confirmarla antes de enviar a alguien.</p>
            }
            @if (r.publicar_foto === false) {
              <p class="ui-texto ui-suave">Esta persona pidió no publicar su foto. El equipo de revisión sí puede verla; no se usará en nada público.</p>
            }
          </ui-tarjeta>

          <ui-tarjeta>
            <app-como-llegar [destino]="r.ubicacion" [aproximada]="!!r.ubicacion_aproximada" [decimales]="3" rotulo="Ubicación aproximada (unos 100 m)" />
          </ui-tarjeta>

          @if (acciones().length) {
            <div class="acciones">
              @for (a of acciones(); track a.estado) {
                <button uiBoton [variante]="a.estado === 'EN_REVISION' ? 'primario' : 'secundario'" type="button" [disabled]="enviando()" (click)="aplicar(a)">
                  <ion-icon [name]="a.icono" aria-hidden="true" />{{ a.etiqueta }}
                </button>
              }
            </div>
          } @else {
            <ui-banner tono="info">Este reporte ya está cerrado y no cambia más.</ui-banner>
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
  readonly fotoError = signal(false);
  readonly enviando = signal(false);
  readonly aviso = signal<{ tono: 'ok' | 'error' | 'alerta'; texto: string } | null>(null);

  readonly estadoTexto = computed(() => TEXTO_ESTADO[this.r()!.estado]);
  readonly tono = computed(() => TONO[this.r()!.estado]);
  readonly tipo = computed(() => nombreTipoRevision(this.r()!.tipo_criadero));
  readonly espera = computed(() => textoEspera(this.r()!.creado_en, new Date()));
  readonly motivoTexto = computed(() => (this.r()?.motivo ? ETIQUETA_MOTIVO[this.r()!.motivo!] : ''));
  readonly acciones = computed(() => accionesDe(this.r()!.estado));

  constructor() {
    addIcons({ arrowUndo, checkmarkCircle, chevronBack, closeCircle, create, eye });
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

  private async enviar(estado: EstadoReporte, motivo?: MotivoReporte): Promise<void> {
    const actual = this.r();
    if (!actual || this.enviando()) return;
    this.enviando.set(true);
    this.aviso.set(null);
    try {
      const nuevo = await this.api.cambiar(actual.id, { estado_esperado: actual.estado, estado, ...(motivo && { motivo }) });
      this.bandeja.actualizar(nuevo);
      this.bandeja.abierto.set(nuevo);
      this.aviso.set({ tono: 'ok', texto: `Listo: ahora está «${TEXTO_ESTADO[nuevo.estado]}».` });
    } catch (e) {
      const cuerpo = e instanceof HttpErrorResponse ? (e.error as { estado_actual?: EstadoReporte } | null) : null;
      if (e instanceof HttpErrorResponse && e.status === 409 && cuerpo?.estado_actual) {
        // Otra persona se adelantó: se muestra lo que ella dejó, sin pisarlo
        const dejado = { ...actual, estado: cuerpo.estado_actual };
        this.bandeja.actualizar(dejado);
        this.bandeja.abierto.set(dejado);
        this.aviso.set({ tono: 'alerta', texto: `Otra persona ya cambió este reporte: ahora está «${TEXTO_ESTADO[cuerpo.estado_actual]}». No se pisó nada.` });
      } else {
        this.aviso.set({ tono: 'error', texto: `${mensajeError(e)} (${codigoError(e)})` });
      }
    } finally {
      this.enviando.set(false);
    }
  }
}
