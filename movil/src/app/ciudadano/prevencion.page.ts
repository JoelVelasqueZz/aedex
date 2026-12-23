import { HttpClient } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { arrowBackOutline } from 'ionicons/icons';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';

interface Situacion {
  tendencia: 'SUBE' | 'ESTABLE' | 'BAJA' | 'SIN_DATOS';
  mensaje: string;
  fechaCorte?: string;
  preliminar: boolean;
}

/** Consejos generales. La app no diagnostica ni da tratamientos. */
@Component({
  selector: 'app-prevencion',
  imports: [IonButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar],
  styles: `
    h2, p { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); padding-top: var(--espacio-4); }
    h2 { margin-bottom: var(--espacio-1); font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    ul { margin: 0; padding: 0; list-style: none; }
    li { padding: var(--espacio-3) 0; border-bottom: 1px solid var(--borde); font-size: var(--letra-cuerpo); line-height: 1.5; }
    .fecha { margin-top: var(--espacio-1); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start">
          <ion-button data-volver (click)="volver()" aria-label="Volver a Inicio"><ion-icon slot="icon-only" name="arrow-back-outline" aria-hidden="true" /></ion-button>
        </ion-buttons>
        <ion-title>Prevención</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        @if (situacion(); as s) {
          <section class="situacion">
            <h2>El dengue en el país</h2>
            <p class="ui-texto">{{ s.mensaje }}</p>
            @if (s.fechaCorte) {
              <p class="ui-texto ui-suave fecha">Datos {{ s.preliminar ? 'preliminares ' : '' }}del Ministerio de Salud hasta el {{ fecha(s.fechaCorte) }}.</p>
            }
          </section>
        }
        <section>
          <h2>El mosquito cría en agua quieta</h2>
          <p class="ui-texto">Una vez por semana, revisa la casa y el patio.</p>
        </section>
        <section>
          <h2>Cada semana</h2>
          <ul>
            <li>Tapa bien los tanques y lava sus paredes con cepillo.</li>
            <li>Vacía floreros, platos de macetas y bebederos.</li>
            <li>Guarda bajo techo botellas, baldes y llantas, o desecha lo que no uses.</li>
            <li>Limpia las canaletas para que el agua corra.</li>
          </ul>
        </section>
        <section>
          <h2>Para evitar picaduras</h2>
          <ul>
            <li>Usa toldo al dormir y mallas en puertas y ventanas.</li>
            <li>Usa repelente siguiendo lo que dice su etiqueta.</li>
          </ul>
        </section>
        <section>
          <h2>Si tienes síntomas</h2>
          <p class="ui-texto">Ante síntomas, acude a un centro de salud. Esta app no diagnostica ni reemplaza la atención médica.</p>
        </section>
      </div>
    </ion-content>
  `,
})
export class PrevencionPage {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  protected readonly situacion = signal<Situacion | null>(null);
  protected readonly fecha = (iso: string) => iso.split('-').reverse().join('/');

  constructor() {
    addIcons({ arrowBackOutline });
  }

  protected volver(): void {
    void this.router.navigateByUrl('/ciudadano/inicio');
  }

  /** Ionic la llama cada vez que se abre la pestaña. Sin red, la pantalla queda solo con los consejos. */
  async ionViewWillEnter(): Promise<void> {
    try {
      const url = `${urlApi()}/api/datos/situacion/ciudadano`;
      this.situacion.set(await firstValueFrom(this.http.get<Situacion>(url).pipe(timeout(8000))));
    } catch {
      // Es un dato de contexto: no se muestra error ni se borra lo último visto
    }
  }
}
