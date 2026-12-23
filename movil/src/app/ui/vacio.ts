import { Component, input } from '@angular/core';

export type Ilustracion = 'reportes' | 'cola' | 'sin-red' | 'sin-resultados' | 'error';

/** La loma del logotipo y su ladera repetida hacia fuera, como curvas de nivel. */
const LOMA = 'M3.6 27.2C8 21.4 9.4 5 15.7 5c6.4 0 6.9 14.6 12.7 22.2';
const LADERAS = [1.34, 1.72, 2.14].map((k) => `translate(16 27.2) scale(${k}) translate(-16 -27.2)`);

/**
 * Estado vacío: un dibujo mínimo con la loma, sus curvas de nivel y el agua de la marca, un título que
 * dice qué pasa, una frase que dice qué hacer y, dentro, la acción. El dibujo cambia solo en un detalle:
 * un punto en la cima (reportes), las curvas cortadas (sin red), discontinuas (sin resultados) o la loma partida (error).
 */
@Component({
  selector: 'ui-vacio',
  template: `
    <div class="ui-vacio">
      <svg viewBox="-20 -22 72 54" aria-hidden="true" [attr.class]="'ui-dibujo ui-dibujo--' + ilustracion()">
        @for (t of laderas; track t) { <path class="ladera" pathLength="100" [attr.d]="loma" [attr.transform]="t" /> }
        @if (ilustracion() === 'error') {
          <path class="loma" d="M3.6 27.2C8 21.4 9.4 5 15.7 5" transform="translate(-1.4 1.6)" />
          <path class="loma" d="M15.7 5c6.4 0 6.9 14.6 12.7 22.2" transform="translate(1.4 -1.6)" />
        } @else {
          <path class="loma" [attr.d]="loma" />
        }
        @if (ilustracion() === 'reportes') { <circle class="punto" cx="15.7" cy="5" r="2.6" /> }
        <path class="agua" d="M10.6 20.9c1.9-1.7 3.6-1.7 5.4 0s3.6 1.7 5.6 0" />
      </svg>
      <h2>{{ titulo() }}</h2>
      <p>{{ texto() }}</p>
      <ng-content />
    </div>
  `,
})
export class UiVacio {
  readonly ilustracion = input<Ilustracion>('reportes');
  readonly titulo = input.required<string>();
  readonly texto = input('');
  protected readonly loma = LOMA;
  protected readonly laderas = LADERAS;
}
