import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline, checkmarkCircle, ellipseOutline, ribbon, ribbonOutline, shareSocialOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { ConfigMovilServicio } from '../core/config-movil';
import { mensajeError } from '../core/mensajes';
import { UiBoton, UiInterruptor, UiProgreso } from '../ui';
import { Patio } from './patio';
import { RecordatorioSemanal } from './recordatorio-semanal';
import { compartirTarjeta, imagenTarjeta, textosTarjeta } from './tarjeta';

/** Lista semanal del patio, recordatorio y tarjeta para compartir. Todo queda en el teléfono. */
@Component({
  selector: 'app-patio',
  imports: [Aviso, IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, RecordatorioSemanal, UiBoton, UiInterruptor, UiProgreso],
  styles: `
    h2, p { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); padding-top: var(--espacio-4); }
    section { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--espacio-3); }
    h2 { font-size: var(--letra-subtitulo); font-weight: var(--peso-etiqueta); }
    .avance { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0 var(--espacio-3); }
    .tarea { display: flex; align-items: center; gap: var(--espacio-3); width: 100%; min-height: 60px; padding: var(--espacio-3) 0; border: 0; border-bottom: 1px solid var(--borde); background: none; color: var(--texto); font: inherit; font-size: var(--letra-texto); line-height: 1.4; text-align: start; }
    .tarea ion-icon { flex: none; font-size: var(--icono-l); color: var(--borde-control); }
    .tarea[aria-checked='true'] { color: var(--suave); }
    .tarea[aria-checked='true'] ion-icon { color: var(--ok-texto); }
    .tarea:focus-visible { outline: 3px solid var(--acento-texto); outline-offset: -3px; }
    .insignias { display: grid; gap: var(--espacio-3); margin: 0; padding: 0; list-style: none; }
    .insignias li { display: flex; align-items: center; gap: var(--espacio-3); }
    .insignias ion-icon { flex: none; font-size: var(--icono); color: var(--suave); }
    .insignias .ganada ion-icon { color: var(--acento-texto); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button (click)="volver()" aria-label="Volver a Inicio"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
        </ion-buttons>
        <ion-title>Mi patio</ion-title>
      </ion-toolbar>
    </ion-header>
    @if (error()) { <app-aviso [texto]="error()" accion="Reintentar" (actuar)="compartir()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="ui-pagina">
        <section>
          <div class="avance">
            <h2>Revisión de esta semana</h2>
            <p class="ui-texto ui-suave" role="status">{{ patio.hechos() }} de {{ patio.lista().length }} hechas</p>
          </div>
          <ui-progreso [valor]="patio.hechos() / (patio.lista().length || 1)" etiqueta="Revisiones de esta semana" />
          <div role="group" aria-label="Qué revisar en el patio">
            @for (i of patio.lista(); track i.id) {
              <button type="button" role="checkbox" class="tarea" [attr.aria-checked]="patio.marcados().has(i.id)" (click)="patio.alternar(i.id)">
                <ion-icon [name]="patio.marcados().has(i.id) ? 'checkmark-circle' : 'ellipse-outline'" aria-hidden="true" />{{ i.texto }}
              </button>
            }
          </div>
          @if (patio.hechos() > 0) {
            <button uiBoton variante="secundario" type="button" [disabled]="compartiendo()" (click)="compartir()">
              <ion-icon name="share-social-outline" aria-hidden="true" />Compartir mi revisión
            </button>
            <p class="ui-texto ui-suave">La imagen solo dice que revisaste tu patio: no lleva tu ubicación ni tu nombre.</p>
          }
        </section>

        <section>
          <h2>Recordatorio</h2>
          <app-recordatorio-semanal />
        </section>

        <section>
          <h2>Constancia</h2>
          <div class="ui-lista"><ui-interruptor titulo="Mostrar insignias" detalle="Solo las ves tú, en este teléfono" [marcado]="patio.insigniasVisibles()" (marcadoChange)="patio.verInsignias($event)" /></div>
          @if (patio.insigniasVisibles()) {
            <ul class="insignias">
              @for (i of patio.insignias(); track i.id) {
                <li [class.ganada]="i.ganada">
                  <ion-icon [name]="i.ganada ? 'ribbon' : 'ribbon-outline'" aria-hidden="true" />
                  <span class="ui-texto" [class.ui-suave]="!i.ganada">{{ i.texto }}{{ i.ganada ? '' : ' (aún\u00a0no)' }}</span>
                </li>
              }
            </ul>
          }
        </section>
      </div>
    </ion-content>
  `,
})
export class PatioPage {
  protected readonly patio = inject(Patio);
  private readonly config = inject(ConfigMovilServicio);
  private readonly router = inject(Router);

  protected readonly error = signal('');
  protected readonly compartiendo = signal(false);

  constructor() {
    addIcons({ arrowBackOutline, checkmarkCircle, ellipseOutline, ribbon, ribbonOutline, shareSocialOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    await this.patio.cargar(new Date(), this.config.config().elNino === 'FUERTE');
  }

  protected volver(): void {
    void this.router.navigateByUrl('/ciudadano/inicio');
  }

  protected async compartir(): Promise<void> {
    this.error.set('');
    this.compartiendo.set(true);
    try {
      const textos = textosTarjeta(this.patio.hechos(), this.patio.lista().length, new Date());
      await compartirTarjeta(await imagenTarjeta(textos), textos);
    } catch (e) {
      const m = mensajeError(e);
      if (!/cancel/i.test(m)) this.error.set(`No se pudo compartir. ${m}`);
    } finally {
      this.compartiendo.set(false);
    }
  }
}
