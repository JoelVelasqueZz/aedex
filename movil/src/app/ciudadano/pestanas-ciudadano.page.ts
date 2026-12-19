import { Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { camera, list, settings, shieldCheckmark } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { FranjaSync } from '../componentes/franja-sync';

/** Barra inferior del ciudadano. Los estilos son los de `.vt-tabs` en global.scss. */
@Component({
  selector: 'app-pestanas-ciudadano',
  imports: [FranjaSync, IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <app-franja-sync />
      <ion-tab-bar slot="bottom" class="vt-tabs">
        <ion-tab-button tab="reportar" href="/ciudadano/reportar">
          <ion-icon name="camera" aria-hidden="true" />
          <ion-label>Reportar</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="mis-reportes" href="/ciudadano/mis-reportes">
          <ion-icon name="list" aria-hidden="true" />
          <ion-label>Mis reportes</ion-label>
          @if (total()) {
            <ion-badge [color]="cola.rechazadas() ? 'danger' : 'warning'">{{ total() }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="prevencion" href="/ciudadano/prevencion">
          <ion-icon name="shield-checkmark" aria-hidden="true" />
          <ion-label>Prevención</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="ajustes" href="/ciudadano/ajustes">
          <ion-icon name="settings" aria-hidden="true" />
          <ion-label>Ajustes</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class PestanasCiudadanoPage {
  readonly cola = inject(Sincronizador);
  readonly total = computed(() => this.cola.pendientes() + this.cola.rechazadas());

  constructor() {
    addIcons({ camera, list, settings, shieldCheckmark });
  }
}
