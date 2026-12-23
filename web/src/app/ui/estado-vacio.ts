import { Component, input } from '@angular/core';

@Component({
  selector: 'app-estado-vacio',
  template: `
    <svg viewBox="0 0 120 56" aria-hidden="true" focusable="false">
      <path d="M4 48C22 44 28 14 48 14c17 0 20 26 34 26 12 0 18-12 34-14" />
      <path class="tenue" d="M18 48c10-4 16-20 29-20 12 0 17 20 32 20M36 48c4-2 6-7 11-7s8 5 13 7" />
      <path class="agua" d="M84 50c4-3 8-3 12 0s8 3 12 0" />
    </svg>
    <h3>{{ titulo() }}</h3>
    @if (texto()) {
      <p>{{ texto() }}</p>
    }
    <ng-content />
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--espacio-2); padding: var(--espacio-5) var(--espacio-4); color: var(--suave); }
    svg { width: 120px; height: 56px; fill: none; stroke: var(--borde-control); stroke-width: 2; stroke-linecap: round; }
    .tenue { opacity: 0.45; }
    .agua { stroke: var(--acento-texto); }
    h3 { margin: 0; }
    p { margin: 0; max-width: 40ch; }
  `,
})
export class EstadoVacio {
  readonly titulo = input.required<string>();
  readonly texto = input('');
}
