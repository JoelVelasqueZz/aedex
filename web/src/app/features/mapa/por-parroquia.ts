import { Component, input, output } from '@angular/core';

export interface FilaParroquia {
  codigo: string;
  etiqueta: string;
  urbana: boolean;
  ovitrampas: number;
  leidas: number;
  conHuevos: number;
}

/** El cantón parroquia a parroquia, con las mismas ovitrampas y el mismo periodo que el mapa. */
@Component({
  selector: 'app-por-parroquia',
  template: `
    <h3>Por parroquia</h3>
    @if (fallo()) {
      <p class="suave" role="alert">No se pudieron cargar las parroquias. <button type="button" class="enlace" (click)="reintentar.emit()">Reintentar</button></p>
    } @else if (!filas()) {
      <p class="suave" role="status">Cargando las parroquias…</p>
    } @else {
      <table>
        <thead>
          <tr><th scope="col">Parroquia</th><th scope="col">Ovitrampas</th><th scope="col">Leídas</th><th scope="col">Con huevos</th></tr>
        </thead>
        <tbody>
          @for (f of filas(); track f.codigo) {
            <tr [class.urbana]="f.urbana" [class.elegida]="f.codigo === elegida()">
              <th scope="row">
                @if (f.codigo) {
                  <button type="button" [attr.aria-pressed]="f.codigo === elegida()" (click)="elegir.emit(f.codigo === elegida() ? '' : f.codigo)">{{ f.etiqueta }}</button>
                } @else {
                  {{ f.etiqueta }}
                }
              </th>
              @if (f.ovitrampas) {
                <td>{{ f.ovitrampas }}</td><td>{{ f.leidas }}</td><td>{{ f.leidas ? f.conHuevos : '—' }}</td>
              } @else {
                <td colspan="3" class="sin">Sin ovitrampas</td>
              }
            </tr>
          }
        </tbody>
        <tfoot>
          <tr><th scope="row">Todo el cantón</th><td>{{ total().ovitrampas }}</td><td>{{ total().leidas }}</td><td>{{ total().conHuevos }}</td></tr>
        </tfoot>
      </table>
      @if (hayUrbanas()) {
        <p class="suave">Las urbanas (con sangría) detallan su cabecera: no se suman aparte.</p>
      }
    }
  `,
  styles: `
    :host { display: block; margin-top: var(--espacio-5); }
    h3 { margin: 0 0 var(--espacio-2); font-size: var(--letra-cuerpo); }
    table { width: 100%; border-collapse: collapse; font-size: var(--letra-detalle); font-variant-numeric: tabular-nums; }
    th, td { padding: var(--espacio-1); border-bottom: 1px solid var(--borde); text-align: right; font-weight: 400; }
    thead th { color: var(--suave); vertical-align: bottom; }
    th:first-child { padding-left: 0; text-align: left; }
    .urbana th { padding-left: var(--espacio-4); }
    .elegida { background: var(--acento-fondo); }
    .elegida button, tfoot :is(th, td) { font-weight: 700; }
    .sin { color: var(--suave); }
    tbody button { min-height: 28px; padding: 0; border: 0; background: none; color: var(--acento-texto); font: inherit; text-align: left; }
    p { margin: var(--espacio-2) 0 0; font-size: var(--letra-detalle); }
    .enlace { min-height: 0; padding: 0; border: 0; background: none; color: var(--acento-texto); text-decoration: underline; }
  `,
})
export class PorParroquia {
  /** null: todavía no se sabe. */
  readonly filas = input.required<FilaParroquia[] | null>();
  readonly total = input.required<{ ovitrampas: number; leidas: number; conHuevos: number }>();
  readonly hayUrbanas = input(false);
  readonly elegida = input<string | null>(null);
  readonly fallo = input(false);
  readonly elegir = output<string>();
  readonly reintentar = output<void>();
}
