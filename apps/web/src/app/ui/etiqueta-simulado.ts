import { Component } from '@angular/core';

@Component({
  selector: 'app-etiqueta-simulado',
  template: 'SIMULADO',
  styles: `:host { display: inline-block; padding: var(--espacio-1) var(--espacio-2); border-radius: var(--radio-s); background: var(--aviso-fondo); color: var(--aviso-texto); font-size: var(--letra-etiqueta); font-weight: 700; letter-spacing: 0.08em; }`,
})
export class EtiquetaSimulado {}
