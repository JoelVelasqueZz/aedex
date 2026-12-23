import { Component, inject } from '@angular/core';
import { Simulado } from '../core/simulado';

/** La etiqueta «SIMULADO», discreta y una sola por pantalla. Quien lo usa decide si el dato es simulado; el interruptor, si se ve. */
@Component({
  selector: 'app-etiqueta-simulado',
  styles: `:host { display: contents; }`,
  template: `
    @if (simulado.visible()) {
      <span class="vt-chip vt-chip--simulado">SIMULADO</span>
    }
  `,
})
export class EtiquetaSimulado {
  protected readonly simulado = inject(Simulado);
}
