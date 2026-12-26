import { Component, input } from '@angular/core';
import { EtiquetaSimulado } from './etiqueta-simulado';

@Component({
  selector: 'app-encabezado-pagina',
  imports: [EtiquetaSimulado],
  template: `
    <div class="texto">
      <ng-content select="[sobretitulo]" />
      <h1>{{ titulo() }}</h1>
      @if (sobretitulo() || simulado()) {
        <div class="debajo">
          @if (sobretitulo()) {
            <p class="bajada">{{ sobretitulo() }}</p>
          }
          @if (simulado()) {
            <app-etiqueta-simulado />
          }
        </div>
      }
    </div>
    <div class="acciones"><ng-content /></div>
  `,
  styles: `
    :host { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: flex-end; gap: var(--espacio-4); }
    .texto { display: grid; justify-items: start; gap: var(--espacio-2); }
    h1 { margin: 0; font-size: var(--letra-portada); line-height: 1.1; }
    .debajo { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2) var(--espacio-3); min-height: 28px; }
    .bajada { margin: 0; color: var(--suave); }
    .acciones { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    @media (max-width: 47.5em) { :host { align-items: flex-start; } }
  `,
})
export class EncabezadoPagina {
  readonly titulo = input.required<string>();
  readonly sobretitulo = input('');
  readonly simulado = input(false);
}
