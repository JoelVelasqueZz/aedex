import { Component, input } from '@angular/core';
import { EtiquetaSimulado } from './etiqueta-simulado';

@Component({
  selector: 'app-encabezado-pagina',
  imports: [EtiquetaSimulado],
  template: `
    <div>
      <ng-content select="[sobretitulo]" />
      @if (sobretitulo()) {
        <p class="sobretitulo">{{ sobretitulo() }}</p>
      }
      <div class="titulo">
        <h1>{{ titulo() }}</h1>
        @if (simulado()) {
          <app-etiqueta-simulado />
        }
      </div>
    </div>
    <div class="acciones"><ng-content /></div>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: var(--espacio-4); margin-bottom: var(--espacio-6); }
    .titulo { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-4); }
    h1 { margin: 0; }
    .acciones { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
  `,
})
export class EncabezadoPagina {
  readonly titulo = input.required<string>();
  readonly sobretitulo = input('');
  readonly simulado = input(false);
}
