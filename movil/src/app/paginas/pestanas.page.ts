import { Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { person, scan, sync, today } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';

/** Barra inferior. Los estilos están en global.scss (las pestañas van en shadow DOM). */
@Component({
  selector: 'app-pestanas',
  imports: [IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <ion-tab-bar slot="bottom" class="vt-tabs">
        <ion-tab-button tab="ruta" href="/ruta">
          <ion-icon name="today" aria-hidden="true" />
          <ion-label>Hoy</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="escanear" href="/escanear" class="vt-tab-escanear">
          <span class="vt-pulso" aria-hidden="true"><ion-icon name="scan" /></span>
          <ion-label>Escanear</ion-label>
        </ion-tab-button>
        <ion-tab-button tab="pendientes" href="/pendientes" [attr.aria-label]="etiquetaPendientes()">
          <ion-icon name="sync" aria-hidden="true" />
          <ion-label>Pendientes</ion-label>
          @if (total()) {
            <ion-badge [color]="cola.rechazadas() ? 'danger' : 'warning'">{{ total() }}</ion-badge>
          }
        </ion-tab-button>
        <ion-tab-button tab="perfil" href="/perfil">
          <ion-icon name="person" aria-hidden="true" />
          <ion-label>Perfil</ion-label>
        </ion-tab-button>
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class PestanasPage {
  readonly cola = inject(Sincronizador);
  readonly total = computed(() => this.cola.pendientes() + this.cola.rechazadas());
  readonly etiquetaPendientes = computed(() =>
    this.total() ? `Pendientes, ${this.cola.pendientes()} por enviar, ${this.cola.rechazadas()} rechazadas` : 'Pendientes',
  );

  constructor() {
    addIcons({ person, scan, sync, today });
  }
}
