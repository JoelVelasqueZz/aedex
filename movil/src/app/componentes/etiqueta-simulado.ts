import { Component, inject, input } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { flaskOutline } from 'ionicons/icons';
import { Simulado } from '../core/simulado';

/** El chip «SIMULADO». Quien lo usa decide si el dato es simulado; el interruptor, si se ve. */
@Component({
  selector: 'app-etiqueta-simulado',
  imports: [IonIcon],
  styles: `:host { display: contents; }`,
  template: `
    @if (simulado.visible()) {
      <span class="vt-chip vt-chip--medio">
        @if (icono()) { <ion-icon name="flask-outline" aria-hidden="true" /> }SIMULADO
      </span>
    }
  `,
})
export class EtiquetaSimulado {
  readonly icono = input(true);
  protected readonly simulado = inject(Simulado);

  constructor() {
    addIcons({ flaskOutline });
  }
}
