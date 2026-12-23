import { DatePipe } from '@angular/common';
import { Component, inject } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkCircleOutline, informationCircleOutline } from 'ionicons/icons';
import { Avisos } from '../core/avisos';
import { ROL_CIUDADANO, Sesion } from '../core/sesion';
import { UiBoton, UiVacio } from '../ui';

const ICONO = { ok: 'checkmark-circle-outline', alerta: 'alert-circle-outline', info: 'information-circle-outline' } as const;

/** Bandeja de avisos de este teléfono. Lo nuevo sale arriba; al abrirla todo queda leído. */
@Component({
  selector: 'app-avisos',
  imports: [DatePipe, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiBoton, UiVacio],
  styles: `
    .ui-filas { margin: 0; }
    .ui-linea { display: flex; align-items: flex-start; justify-content: flex-start; gap: var(--espacio-3); padding: var(--espacio-3) 0; }
    ion-icon { flex: none; font-size: var(--icono); color: var(--suave); }
    .ok ion-icon { color: var(--ok-texto); }
    .alerta ion-icon { color: var(--peligro-texto); }
    .texto { display: grid; gap: var(--espacio-1); min-width: 0; overflow-wrap: anywhere; }
    button { justify-self: start; padding-inline: 0; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button [defaultHref]="volver" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Avisos</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (avisos.lista().length) {
          <ul class="ui-filas">
            @for (a of avisos.lista(); track a.id) {
              <li class="ui-linea {{ a.tono }}">
                <ion-icon [name]="icono[a.tono]" aria-hidden="true" />
                <span class="texto">
                  <span class="nombre">{{ a.titulo }}</span>
                  <span class="detalle">{{ a.texto }}</span>
                  <span class="detalle">{{ a.fecha | date: 'dd/MM, HH:mm' }}</span>
                </span>
              </li>
            }
          </ul>
          <button uiBoton variante="texto" type="button" (click)="avisos.vaciar()">Borrar todos los avisos</button>
        } @else {
          <ui-vacio ilustracion="cola" titulo="Sin avisos" texto="Aquí verás cuando un reporte o una inspección se envíe o necesite tu atención." />
        }
      </div>
    </ion-content>
  `,
})
export class AvisosPage {
  readonly avisos = inject(Avisos);
  readonly icono = ICONO;
  readonly volver = inject(Sesion).usuario()?.rol === ROL_CIUDADANO ? '/ciudadano/ajustes' : '/ajustes';

  constructor() {
    addIcons({ alertCircleOutline, checkmarkCircleOutline, informationCircleOutline });
  }

  /** Mostrarlos ya es leerlos. */
  ionViewDidEnter(): void {
    void this.avisos.marcarLeidos();
  }
}
