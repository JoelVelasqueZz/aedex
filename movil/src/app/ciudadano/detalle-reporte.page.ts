import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnDestroy, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AlertController, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { mensajeError, puntuar } from '../core/mensajes';
import { Red } from '../core/red';
import { UiBanner, UiBoton, UiSkeleton } from '../ui';
import { ApiReportes } from './api-reportes';
import { IconoCriadero } from './icono-criadero';
import { EstadoReporte, Reporte, TEXTO_CERRADO, TEXTO_ESTADO, TEXTO_MOTIVO, nombreTipo, pasosDeEstado, sePuedeCambiar } from './reporte';

/** Un reporte propio: cómo va y, mientras nadie lo haya atendido, editarlo o anularlo. */
@Component({
  selector: 'app-detalle-reporte',
  imports: [DatePipe, EtiquetaSimulado, IconoCriadero, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiBanner, UiBoton, UiSkeleton],
  styleUrl: 'reportar.page.scss',
  styles: `
    .cabeza { display: flex; align-items: center; gap: var(--espacio-3); }
    .ui-pasos { margin: 0; }
    .acciones { display: grid; gap: var(--espacio-2); justify-items: center; }
    .acciones [principal] { justify-self: stretch; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button data-volver aria-label="Volver a mis reportes" (click)="volver()"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
        </ion-buttons>
        <ion-title>Mi reporte</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (aviso()) { <ui-banner tono="alerta">{{ aviso() }}</ui-banner> }
        @if (error()) { <ui-banner [tono]="red.conectado() ? 'error' : 'sinred'" accion="Reintentar" (accionar)="cargar()">{{ error() }}</ui-banner> }

        @if (r(); as r) {
          <header class="cabeza">
            <app-icono-criadero [tipo]="r.tipo_criadero" />
            <div><h1>{{ nombre(r) }}</h1><p class="ui-texto"><strong>{{ estado(r.estado) }}</strong></p></div>
          </header>
          @if (r.simulado) { <app-etiqueta-simulado /> }

          <section>
            <ol class="ui-pasos" [class.anulado]="r.estado === 'ANULADO'" [attr.aria-label]="'Estado del reporte: ' + estado(r.estado)">
              @for (p of pasos(r.estado); track p.texto) {
                <li [class.hecho]="p.hecho" [class.actual]="p.actual" [attr.aria-current]="p.actual ? 'step' : null">{{ p.texto }}</li>
              }
            </ol>
            @if (r.motivo) { <p class="ui-texto">{{ motivos[r.motivo] }}</p> }
            @if (r.estado === 'ANULADO') { <p class="ui-texto">Anulaste este reporte: ya no cuenta y su foto se borró.</p> }
          </section>

          @if (foto()) { <img class="foto" [src]="foto()" alt="La foto de tu reporte" /> }

          <dl class="resumen">
            <div><dt>Creado</dt><dd>{{ r.creado_en | date: 'dd/MM/yyyy, HH:mm' }}</dd></div>
            @if (r.actualizado_en) { <div><dt>Último cambio de estado</dt><dd>{{ r.actualizado_en | date: 'dd/MM/yyyy, HH:mm' }}</dd></div> }
            <div><dt>Cantón</dt><dd>{{ r.canton ?? 'Sin elegir' }}</dd></div>
            <!-- Sin GPS es la última conocida o el centro del cantón: el error no son 100 m -->
            <div><dt>Ubicación</dt><dd>{{ r.ubicacion_aproximada ? 'Aproximada, sin GPS' : 'Aproximada (unos 100 m)' }}</dd></div>
          </dl>

          @if (sePuedeCambiar(r)) {
            @if (!red.conectado()) { <ui-banner tono="sinred">Para editar o anular necesitas conexión.</ui-banner> }
            <div class="acciones">
              <button uiBoton principal type="button" [disabled]="!red.conectado() || ocupado()" (click)="editar(r.id)">Editar</button>
              <button uiBoton variante="texto" type="button" [disabled]="!red.conectado() || ocupado()" (click)="anular()">Anular reporte</button>
            </div>
          }
        } @else if (!error()) {
          <div role="status" aria-label="Cargando el reporte"><ui-skeleton ancho="50%" /><ui-skeleton alto="160px" /></div>
        }
      </div>
    </ion-content>
  `,
})
export class DetalleReportePage implements OnDestroy {
  private readonly api = inject(ApiReportes);
  private readonly router = inject(Router);
  private readonly alertas = inject(AlertController);
  protected readonly red = inject(Red);
  private readonly id = inject(ActivatedRoute).snapshot.paramMap.get('id') ?? '';

  readonly r = signal<Reporte | null>(null);
  readonly foto = signal('');
  readonly error = signal('');
  readonly aviso = signal('');
  readonly ocupado = signal(false);

  protected readonly motivos = TEXTO_MOTIVO;
  protected readonly pasos = pasosDeEstado;
  protected readonly sePuedeCambiar = sePuedeCambiar;

  constructor() {
    addIcons({ arrowBackOutline });
  }

  protected nombre(r: Reporte): string {
    return nombreTipo(r.tipo_criadero);
  }

  protected estado(e: EstadoReporte | undefined): string {
    return TEXTO_ESTADO[e ?? 'RECIBIDO'];
  }

  async ionViewWillEnter(): Promise<void> {
    this.aviso.set('');
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.error.set('');
    try {
      this.mostrar(await this.api.detalle(this.id));
    } catch (e) {
      this.error.set(puntuar(`No se puede cargar el reporte. ${mensajeError(e)}`));
    }
  }

  ngOnDestroy(): void {
    this.soltarFoto();
  }

  volver(): void {
    void this.router.navigateByUrl('/ciudadano/mis-reportes');
  }

  editar(id: string): void {
    void this.router.navigateByUrl(`/ciudadano/mis-reportes/${id}/editar`);
  }

  async anular(): Promise<void> {
    const r = this.r();
    if (!r || this.ocupado() || !this.red.conectado()) return;
    const alerta = await this.alertas.create({
      header: 'Anular reporte',
      message: 'El reporte dejará de contar y su foto se borrará. No se puede deshacer.',
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: 'Anular', role: 'destructive' }],
    });
    await alerta.present();
    if ((await alerta.onDidDismiss()).role !== 'destructive') return;

    this.ocupado.set(true);
    this.aviso.set('');
    try {
      this.mostrar(await this.api.anular(r.id));
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 409) {
        const estado = (e.error as { estado_actual?: EstadoReporte } | null)?.estado_actual;
        this.aviso.set(`${TEXTO_CERRADO[estado ?? 'ATENDIDO'] ?? 'Ya cambió de estado'}; tu reporte no se anuló.`);
        await this.cargar();
      } else {
        this.aviso.set(puntuar(`No se pudo anular. ${mensajeError(e)}`));
      }
    } finally {
      this.ocupado.set(false);
    }
  }

  private mostrar(r: Reporte): void {
    this.r.set(r);
    if (!r.tiene_foto) this.soltarFoto();
    else if (!this.foto()) void this.cargarFoto(r.id);
  }

  /** Si no llega, el resto del detalle se lee igual: se vuelve a pedir al entrar de nuevo. */
  private async cargarFoto(id: string): Promise<void> {
    try {
      this.foto.set(URL.createObjectURL(await this.api.foto(id)));
    } catch {
      this.foto.set('');
    }
  }

  private soltarFoto(): void {
    if (this.foto()) URL.revokeObjectURL(this.foto());
    this.foto.set('');
  }
}
