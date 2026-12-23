import { Component, input } from '@angular/core';
import { EtiquetaSimulado } from './etiqueta-simulado';

@Component({
  selector: 'app-encabezado-pagina',
  imports: [EtiquetaSimulado],
  template: `
    <div>
      <ng-content select="[sobretitulo]" />
      @if (sobretitulo() || simulado()) {
        <div class="encima">
          @if (sobretitulo()) {
            <p class="sobretitulo">{{ sobretitulo() }}</p>
          }
          @if (simulado()) {
            <app-etiqueta-simulado />
          }
        </div>
      }
      <h1>{{ titulo() }}</h1>
    </div>
    <div class="acciones"><ng-content /></div>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: var(--espacio-4); margin-bottom: var(--espacio-5); }
    .encima { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2) var(--espacio-3); margin-bottom: var(--espacio-2); }
    h1 { margin: 0; }
    .acciones { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
  `,
})
export class EncabezadoPagina {
  readonly titulo = input.required<string>();
  readonly sobretitulo = input('');
  readonly simulado = input(false);
}
