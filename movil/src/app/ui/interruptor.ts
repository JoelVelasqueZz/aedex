import { Component, input, model } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { vibrarToque } from '../inspeccion/tacto';

/** Fila con interruptor. Toda la fila se toca (48 px de alto como mínimo). */
@Component({
  selector: 'ui-interruptor',
  imports: [IonIcon],
  styles: ':host { display: contents; }',
  template: `
    <button type="button" role="switch" class="ui-fila" [attr.aria-checked]="marcado()" (click)="alternar()">
      @if (icono()) {
        <span class="ui-fila__icono"><ion-icon [name]="icono()" aria-hidden="true" /></span>
      }
      <span class="ui-fila__texto">
        <span class="ui-fila__titulo">{{ titulo() }}</span>
        @if (detalle()) {
          <span class="ui-fila__detalle">{{ detalle() }}</span>
        }
      </span>
      <span class="ui-interruptor" aria-hidden="true"></span>
    </button>
  `,
})
export class UiInterruptor {
  readonly titulo = input.required<string>();
  readonly detalle = input('');
  readonly icono = input('');
  readonly marcado = model(false);

  protected alternar(): void {
    this.marcado.update((v) => !v);
    void vibrarToque();
  }
}
