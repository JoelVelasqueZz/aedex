import { Component, input } from '@angular/core';

@Component({
  selector: 'app-estado-vacio',
  template: `
    <svg viewBox="0 0 96 64" aria-hidden="true" focusable="false">
      <path d="M30 12 44 20v16l-14 8-14-8V20z" />
      <path d="M66 24 80 32v16l-14 8-14-8V32z" stroke-dasharray="4 4" />
      <circle cx="30" cy="28" r="3.5" />
    </svg>
    <h3>{{ titulo() }}</h3>
    @if (texto()) {
      <p>{{ texto() }}</p>
    }
    <ng-content />
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--espacio-2); padding: var(--espacio-5) var(--espacio-4); color: var(--suave); }
    svg { width: 96px; height: 64px; fill: none; stroke: var(--borde-control); stroke-width: 2; stroke-linejoin: round; }
    circle { fill: var(--acento-texto); stroke: none; }
    h3 { margin: 0; }
    p { margin: 0; max-width: 40ch; }
  `,
})
export class EstadoVacio {
  readonly titulo = input.required<string>();
  readonly texto = input('');
}
