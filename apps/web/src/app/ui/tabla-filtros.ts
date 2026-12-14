import { Component, computed, input, signal } from '@angular/core';
import { EstadoVacio } from './estado-vacio';

export interface Columna {
  clave: string;
  titulo: string;
  numerica?: boolean;
}

let siguiente = 0;

/** Tabla con búsqueda; los filtros propios de cada pantalla se proyectan junto al buscador. */
@Component({
  selector: 'app-tabla-filtros',
  imports: [EstadoVacio],
  template: `
    <div class="filtros">
      <div>
        <label [for]="id">Buscar en la tabla</label>
        <input [id]="id" type="search" autocomplete="off" #campo (input)="consulta.set(campo.value)" />
      </div>
      <ng-content />
    </div>
    <div class="marco" tabindex="0" role="region" [attr.aria-label]="titulo()">
      <table>
        <caption class="solo-lectores">{{ titulo() }}</caption>
        <thead>
          <tr>
            @for (c of columnas(); track c.clave) {
              <th scope="col" [class.numerica]="c.numerica">{{ c.titulo }}</th>
            }
          </tr>
        </thead>
        <tbody>
          @for (f of visibles(); track $index) {
            <tr>
              @for (c of columnas(); track c.clave) {
                <td [class.numerica]="c.numerica">{{ f[c.clave] }}</td>
              }
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (!visibles().length) {
      <app-estado-vacio [titulo]="filas().length ? 'Ninguna fila coincide' : 'Sin registros'" />
    }
  `,
  styles: `
    :host { display: block; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-4); }
    .filtros { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--espacio-4); margin-bottom: var(--espacio-4); }
    .filtros label { display: block; font-size: var(--letra-texto); margin-bottom: var(--espacio-1); }
    .marco { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: var(--espacio-3); border-bottom: 1px solid var(--borde); }
    th { color: var(--suave); font-size: var(--letra-etiqueta); letter-spacing: 0.08em; text-transform: uppercase; }
    .numerica { text-align: right; font-variant-numeric: tabular-nums; }
  `,
})
export class TablaFiltros {
  readonly titulo = input.required<string>();
  readonly columnas = input.required<Columna[]>();
  readonly filas = input.required<Record<string, string | number>[]>();
  protected readonly id = `tabla-buscar-${siguiente++}`;
  protected readonly consulta = signal('');
  protected readonly visibles = computed(() => {
    const q = this.consulta().trim().toLowerCase();
    if (!q) return this.filas();
    return this.filas().filter((f) => this.columnas().some((c) => String(f[c.clave] ?? '').toLowerCase().includes(q)));
  });
}
