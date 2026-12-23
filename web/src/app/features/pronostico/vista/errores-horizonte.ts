import { Component, computed, input } from '@angular/core';
import { Errores } from './tipos';

const uno = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Cuántos casos se desvía, por semana de adelanto, frente a repetir la última semana confirmada. */
@Component({
  selector: 'app-errores-horizonte',
  template: `
    <div class="marco" tabindex="0" role="region" [attr.aria-label]="titulo()">
      <table>
        <caption>{{ titulo() }}</caption>
        <thead>
          <tr>
            <th scope="col" rowspan="2">Semanas de adelanto</th>
            <th scope="colgroup" colspan="2">Este pronóstico</th>
            <th scope="colgroup" colspan="2">Repetir la última semana</th>
          </tr>
          <tr>
            <th scope="col">Se desvía</th>
            <th scope="col">Si pesan más los fallos grandes</th>
            <th scope="col">Se desvía</th>
            <th scope="col">Si pesan más los fallos grandes</th>
          </tr>
        </thead>
        <tbody>
          @for (f of filas(); track f.h) {
            <tr>
              <th scope="row">{{ f.h }}</th>
              <td [class.mejor]="f.e.modelo.mae <= f.e.base_persistencia.mae">{{ n(f.e.modelo.mae) }}</td>
              <td [class.mejor]="f.e.modelo.rmse <= f.e.base_persistencia.rmse">{{ n(f.e.modelo.rmse) }}</td>
              <td [class.mejor]="f.e.base_persistencia.mae < f.e.modelo.mae">{{ n(f.e.base_persistencia.mae) }}</td>
              <td [class.mejor]="f.e.base_persistencia.rmse < f.e.modelo.rmse">{{ n(f.e.base_persistencia.rmse) }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .marco { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
    caption { padding-bottom: var(--espacio-2); color: var(--titulo); font-weight: 600; text-align: left; }
    th, td { padding: var(--espacio-2); border-bottom: 1px solid var(--borde); text-align: right; }
    th:first-child { text-align: left; }
    thead th { color: var(--suave); font-size: var(--letra-etiqueta); vertical-align: bottom; }
    thead tr:first-child th[colspan] { color: var(--titulo); }
    .mejor { color: var(--acento-texto); font-weight: 700; }
  `,
})
export class ErroresHorizonte {
  readonly titulo = input.required<string>();
  readonly errores = input.required<Record<string, Errores>>();
  protected readonly n = (v: number) => uno.format(v);
  protected readonly filas = computed(() =>
    Object.entries(this.errores())
      .map(([h, e]) => ({ h: Number(h), e }))
      .sort((a, b) => a.h - b.h),
  );
}
