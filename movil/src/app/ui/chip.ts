import { Component, computed, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';

/** Etiqueta corta con texto (y, si hace falta, icono): el color nunca va solo. */
@Component({
  selector: 'ui-chip',
  imports: [IonIcon],
  template: `
    @if (icono()) {
      <ion-icon [name]="icono()" aria-hidden="true" />
    }
    <ng-content />
  `,
  host: { '[class]': 'clases()' },
})
export class UiChip {
  readonly tono = input<'neutro' | 'acento' | 'aviso' | 'ok' | 'peligro'>('neutro');
  readonly icono = input('');

  protected readonly clases = computed(() => `ui-chip${this.tono() === 'neutro' ? '' : ' ui-chip--' + this.tono()}`);

  constructor() {
    addIcons({ warningOutline });
  }
}
