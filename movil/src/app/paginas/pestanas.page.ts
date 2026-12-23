import { Component, computed, inject } from '@angular/core';
import { IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, ellipsisHorizontalCircleOutline, fileTrayFullOutline, homeOutline, listOutline, paperPlaneOutline, scanOutline, statsChartOutline, todayOutline } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { FranjaSync } from '../componentes/franja-sync';
import { pestanasDe } from '../core/pestanas';
import { Sesion } from '../core/sesion';

/** Aviso de conexión y envíos, arriba, y barra inferior de cuatro pestañas; cambian con el rol. Estilos `.vt-tabs` en global.scss. */
@Component({
  selector: 'app-pestanas',
  imports: [FranjaSync, IonBadge, IonIcon, IonLabel, IonTabBar, IonTabButton, IonTabs],
  template: `
    <ion-tabs>
      <app-franja-sync slot="top" />
      <ion-tab-bar slot="bottom" class="vt-tabs">
        @for (p of pestanas(); track p.tab) {
          <ion-tab-button [tab]="p.tab" [href]="p.href" [attr.aria-label]="p.cola ? etiquetaCola() : null">
            <ion-icon [name]="p.icono" aria-hidden="true" />
            <ion-label>{{ p.etiqueta }}</ion-label>
            @if (p.cola && total()) {
              <ion-badge [color]="cola.rechazadas() ? 'danger' : 'primary'">{{ cola.rechazadas() || total() }}</ion-badge>
            }
          </ion-tab-button>
        }
      </ion-tab-bar>
    </ion-tabs>
  `,
})
export class PestanasPage {
  readonly cola = inject(Sincronizador);
  private readonly sesion = inject(Sesion);
  readonly pestanas = computed(() => pestanasDe(this.sesion.usuario()?.rol));
  readonly total = computed(() => this.cola.pendientes() + this.cola.rechazadas());
  readonly etiquetaCola = computed(() =>
    this.total() ? `Cola, ${this.cola.pendientes()} por enviar, ${this.cola.rechazadas()} rechazadas` : 'Cola',
  );

  constructor() {
    addIcons({ cameraOutline, ellipsisHorizontalCircleOutline, fileTrayFullOutline, homeOutline, listOutline, paperPlaneOutline, scanOutline, statsChartOutline, todayOutline });
  }
}
