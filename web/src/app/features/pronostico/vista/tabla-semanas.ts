import { Component, computed, input, signal } from '@angular/core';
import { Columna, columnas } from './linea';
import { diasDeLaSemana, domingoDeHoy, entero, menosSegura } from './respuesta';
import { DatosLinea } from './tipos';

/** Con las estimadas arriba, caben sin desplazarse. */
const A_LA_VISTA = 12;
type Tipo = 'confirmado' | 'preliminar' | 'estimado' | 'vacio';
const NOMBRE: Record<Tipo, string> = { confirmado: 'Real, confirmado', preliminar: 'Real, sin confirmar', estimado: 'Estimado', vacio: 'Sin datos' };
const tipoDe = (c: Columna): Tipo => (c.observado ? (c.observado.preliminar ? 'preliminar' : 'confirmado') : c.previsto ? 'estimado' : 'vacio');

/** Lo mismo que el gráfico, semana a semana: de lo que se espera hacia atrás. */
@Component({
  selector: 'app-tabla-semanas',
  template: `
    <div class="marco" tabindex="0" role="region" aria-label="Casos por semana, en tabla">
      <table>
        <caption class="solo-lectores">Casos por semana, de la más reciente a la más antigua</caption>
        <thead>
          <tr>
            <th scope="col">Semana</th>
            <th scope="col">Qué es</th>
            <th scope="col" class="num">Casos reales</th>
            <th scope="col" class="num">Estimado</th>
            <th scope="col" class="num">Margen</th>
          </tr>
        </thead>
        <tbody>
          @for (f of vistas(); track f.fecha) {
            <tr [class]="f.tipo">
              <th scope="row"><strong>{{ f.semana }}</strong>&ngsp;<span class="dias">{{ f.dias }}</span></th>
              <td>
                <span class="tipo">
                  <svg viewBox="0 0 28 12" width="28" height="12" aria-hidden="true">
                    @if (f.tipo !== 'vacio') {
                      <line x1="0" x2="28" y1="6" y2="6" />
                    }
                    @if (f.tipo === 'confirmado' || f.tipo === 'preliminar') {
                      <circle cx="14" cy="6" r="3.5" />
                    }
                  </svg>
                  {{ f.nombre }}
                </span>
              </td>
              <td class="num"><strong>{{ f.real }}</strong></td>
              <td class="num" [attr.data-margen]="f.margen">{{ f.estimado }}</td>
              <td class="num suave">{{ f.margen }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
    @if (filas().length > corte) {
      <button type="button" class="mas" [attr.aria-expanded]="todas()" (click)="todas.set(!todas())">{{ todas() ? 'Ver solo las recientes' : 'Ver todas, ' + filas().length + ' semanas' }}</button>
    }
  `,
  styles: `
    :host { display: grid; gap: var(--espacio-2); justify-items: start; min-width: 0; }
    .marco { width: 100%; max-height: 520px; overflow: auto; border-radius: var(--radio-s); }
    table { width: 100%; border-collapse: separate; border-spacing: 0; }
    th, td { padding: var(--espacio-1) var(--espacio-3); border-bottom: 1px solid var(--borde); text-align: left; white-space: nowrap; }
    thead th { position: sticky; top: 0; z-index: 1; padding-block: var(--espacio-2); background: var(--superficie); color: var(--suave); font-size: var(--letra-detalle); }
    tbody th { color: var(--titulo); font-weight: 400; }
    .num { text-align: right; font-variant-numeric: tabular-nums; }
    .dias { color: var(--suave); font-size: var(--letra-detalle); }
    .tipo { display: inline-flex; align-items: center; gap: var(--espacio-2); }
    svg { flex: none; }
    line { stroke: var(--titulo); stroke-width: 2.5; }
    circle { fill: var(--titulo); }
    .preliminar line { stroke: var(--est-preliminar); stroke-width: 2; }
    .preliminar circle { fill: var(--superficie); stroke: var(--est-preliminar); stroke-width: 2; }
    .estimado { background: var(--est-zona); }
    .estimado .tipo, .estimado td:nth-child(4) { color: var(--acento-texto); font-weight: 600; }
    .estimado line { stroke: var(--serie-1); stroke-dasharray: 6 5; }
    .vacio .tipo { color: var(--suave); }
    .mas { border: 0; background: none; color: var(--acento-texto); }
    @media (max-width: 40em) {
      th, td { padding-inline: var(--espacio-2); white-space: normal; }
      .dias, .tipo svg, th:nth-child(5), td:nth-child(5) { display: none; }
      td[data-margen]:not([data-margen='—'])::after { content: attr(data-margen); display: block; color: var(--suave); font-size: var(--letra-detalle); font-weight: 400; }
    }
  `,
})
export class TablaSemanas {
  readonly datos = input.required<DatosLinea>();
  readonly pasadas = input(26);
  readonly fecha = input(new Date());
  protected readonly corte = A_LA_VISTA;
  protected readonly todas = signal(false);
  protected readonly filas = computed(() => {
    const hoy = domingoDeHoy(this.fecha());
    return columnas(this.datos(), { pasadas: this.pasadas(), hasta: hoy })
      .map((c) => {
        const tipo = tipoDe(c);
        return {
          fecha: c.fecha,
          semana: c.semana,
          dias: diasDeLaSemana(c.fecha) + (c.fecha === hoy ? ', esta semana' : ''),
          tipo,
          nombre: tipo === 'estimado' && menosSegura(c.previsto!) ? 'Estimado, menos seguro' : NOMBRE[tipo],
          real: c.observado ? entero(c.observado.casos) : '—',
          estimado: c.previsto ? entero(c.previsto.casos) : '—',
          margen: c.previsto ? `${entero(c.previsto.inferior)} a ${entero(c.previsto.superior)}` : '—',
        };
      })
      .reverse();
  });
  protected readonly vistas = computed(() => (this.todas() ? this.filas() : this.filas().slice(0, A_LA_VISTA)));
}
