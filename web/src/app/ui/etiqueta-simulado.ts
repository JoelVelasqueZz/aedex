import { Component, inject } from '@angular/core';
import { Simulado } from '../core/simulado';

@Component({
  selector: 'app-etiqueta-simulado',
  template: `@if (visible()) {SIMULADO}`,
  host: { '[hidden]': '!visible()' },
  styles: `:host { display: inline-block; padding: var(--espacio-1) var(--espacio-2); border-radius: var(--radio-s); background: var(--aviso-fondo); color: var(--aviso-texto); font-size: var(--letra-etiqueta); font-weight: 700; letter-spacing: 0.04em; } :host([hidden]) { display: none; }`,
})
export class EtiquetaSimulado {
  protected readonly visible = inject(Simulado).visible;
}
