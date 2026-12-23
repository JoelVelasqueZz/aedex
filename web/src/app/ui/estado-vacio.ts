import { Component, input } from '@angular/core';

/** La loma del logotipo y su ladera repetida hacia fuera, como curvas de nivel: el mismo dibujo que en la app. */
const LOMA = 'M3.6 27.2C8 21.4 9.4 5 15.7 5c6.4 0 6.9 14.6 12.7 22.2';
const LADERAS = [1.34, 1.72, 2.14].map((k) => `translate(16 27.2) scale(${k}) translate(-16 -27.2)`);

@Component({
  selector: 'app-estado-vacio',
  template: `
    <svg viewBox="-20 -22 72 54" aria-hidden="true" focusable="false">
      @for (t of laderas; track t) { <path class="ladera" [attr.d]="loma" [attr.transform]="t" /> }
      <path [attr.d]="loma" />
      <path class="agua" d="M10.6 20.9c1.9-1.7 3.6-1.7 5.4 0s3.6 1.7 5.6 0" />
    </svg>
    <h3>{{ titulo() }}</h3>
    @if (texto()) {
      <p>{{ texto() }}</p>
    }
    <ng-content />
  `,
  styles: `
    :host { display: flex; flex-direction: column; align-items: center; text-align: center; gap: var(--espacio-2); padding: var(--espacio-5) var(--espacio-4); color: var(--suave); }
    svg { width: 112px; height: 84px; }
    path { fill: none; stroke: var(--titulo); stroke-width: 2px; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .ladera { stroke: var(--borde-control); stroke-width: 1px; opacity: 0.6; }
    .agua { stroke: var(--marca-oro); }
    h3 { margin: 0; }
    p { margin: 0; max-width: 40ch; }
  `,
})
export class EstadoVacio {
  readonly titulo = input.required<string>();
  readonly texto = input('');
  protected readonly loma = LOMA;
  protected readonly laderas = LADERAS;
}
