import { Component, DestroyRef, inject } from '@angular/core';
import { ESPERA_SECUNDARIA, Intervenciones, describir } from '../../core/intervenciones';

/** Las acciones de control inventadas para la demostración; sin ninguna en el lugar elegido no ocupa sitio. */
@Component({
  selector: 'app-lista-intervenciones',
  template: `
    @if (intervenciones.delLugar().length) {
      <h2 class="rotulo">Intervenciones simuladas</h2>
      <p class="suave">Acciones de control inventadas para la demostración: no ocurrieron. En los datos simulados, los huevos de esa zona bajan unas semanas y después suben en parte.</p>
      <ul>
        @for (i of intervenciones.delLugar(); track i.id) {
          <li>{{ describir(i) }}<span class="suave">, {{ i.canton }}</span></li>
        }
      </ul>
    } @else if (intervenciones.fallo()) {
      <p class="suave" role="status">No se pudieron cargar las intervenciones simuladas. <button type="button" (click)="intervenciones.cargar()">Reintentar</button></p>
    }
  `,
  styles: `
    :host { display: block; }
    .rotulo { margin: var(--espacio-6) 0 var(--espacio-2); }
    p { margin: 0; max-width: 72ch; }
    ul { margin: var(--espacio-3) 0 0; padding: 0; list-style: none; }
    li { padding: var(--espacio-2) 0; border-bottom: 1px solid var(--borde); }
  `,
})
export class ListaIntervenciones {
  protected readonly intervenciones = inject(Intervenciones);
  protected readonly describir = describir;

  constructor() {
    const espera = setTimeout(() => void this.intervenciones.cargar(), ESPERA_SECUNDARIA);
    inject(DestroyRef).onDestroy(() => clearTimeout(espera));
  }
}
