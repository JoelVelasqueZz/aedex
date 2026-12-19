import { Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { map, paperPlane, settings, today } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { FranjaSync } from '../componentes/franja-sync';

/** Franja de estado y barra inferior. Los estilos están en global.scss (van en shadow DOM). */
@Component({
  selector: 'app-pestanas',
  imports: [FranjaSync, IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <app-franja-sync />
      <ion-tab-bar slot="bottom" class="vt-tabs">
        <ion-tab-button tab="ruta" href="/ruta">
          <ion-icon name="today" aria-hidden="true" />
          <ion-label>Hoy</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="mapa" href="/mapa">
          <ion-icon name="map" aria-hidden="true" />
          <ion-label>Mapa</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="pendientes" href="/pendientes" [attr.aria-label]="etiquetaEnviar()">
          <ion-icon name="paper-plane" aria-hidden="true" />
          <ion-label>Enviar</ion-label>
          @if (total()) {
            <ion-badge [color]="cola.rechazadas() ? 'danger' : 'warning'">{{ total() }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="ajustes" href="/ajustes">
          <ion-icon name="settings" aria-hidden="true" />
          <ion-label>Ajustes</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class PestanasPage {
  readonly cola = inject(Sincronizador);
  readonly total = computed(() => this.cola.pendientes() + this.cola.rechazadas());
  readonly etiquetaEnviar = computed(() =>
    this.total() ? `Enviar, ${this.cola.pendientes()} por enviar, ${this.cola.rechazadas()} rechazadas` : 'Enviar',
  );

  constructor() {
    addIcons({ map, paperPlane, settings, today });
  }
}
