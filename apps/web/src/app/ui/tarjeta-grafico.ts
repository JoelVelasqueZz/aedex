import { Component, input, output } from '@angular/core';
import { Esqueleto } from './esqueleto';
import { EstadoError } from './estado-error';
import { EstadoVacio } from './estado-vacio';
import { EtiquetaSimulado } from './etiqueta-simulado';
import type { EstadoDatos } from './tarjeta-indicador';

/** Marco de un gráfico: el dibujo se proyecta dentro. */
@Component({
  selector: 'app-tarjeta-grafico',
  imports: [Esqueleto, EstadoError, EstadoVacio, EtiquetaSimulado],
  template: `
    <header>
      <h2>{{ titulo() }}</h2>
      @if (simulado()) {
        <app-etiqueta-simulado />
      }
    </header>
    @switch (estado()) {
      @case ('cargando') {
        <app-esqueleto [lineas]="6" />
      }
      @case ('error') {
        <app-estado-error (reintentar)="reintentar.emit()" />
      }
      @case ('vacio') {
        <app-estado-vacio titulo="Sin datos" texto="No hay nada que graficar en este periodo." />
      }
      @default {
        <ng-content />
      }
    }
    <p class="fuente">Fuente: {{ fuente() }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-5); }
    header { display: flex; justify-content: space-between; align-items: center; gap: var(--espacio-2); }
    h2 { margin: 0; font-size: var(--letra-subtitulo); }
    .fuente { margin: auto 0 0; color: var(--suave); font-size: var(--letra-etiqueta); }
  `,
})
export class TarjetaGrafico {
  readonly titulo = input.required<string>();
  readonly fuente = input.required<string>();
  readonly estado = input<EstadoDatos>('ok');
  readonly simulado = input(false);
  readonly reintentar = output<void>();
}
