import { Component, inject } from '@angular/core';
import { Simulado } from '../core/simulado';

@Component({
  selector: 'app-etiqueta-simulado',
  template: `@if (visible()) {SIMULADO}`,
  host: { '[hidden]': '!visible()' },
  styles: `:host { display: inline-block; padding: var(--espacio-1) var(--espacio-2); border-radius: var(--radio-s); background: var(--hundido); color: var(--texto); font-size: var(--letra-etiqueta); font-weight: 600; text-transform: lowercase; } :host::first-letter { text-transform: uppercase; } :host([hidden]) { display: none; }`,
})
export class EtiquetaSimulado {
  protected readonly visible = inject(Simulado).visible;
}
