import { Component, computed, input } from '@angular/core';
import { Errores } from './tipos';

/** MAE y RMSE por semana de adelanto, frente a repetir la última semana confirmada. */
@Component({
  selector: 'app-errores-horizonte',
  template: `
    <div class="marco" tabindex="0" role="region" [attr.aria-label]="titulo()">
      <table>
        <caption>{{ titulo() }}</caption>
        <thead>
          <tr>
            <th scope="col">Semanas desde la última confirmada</th>
            <th scope="col">Modelo MAE</th>
            <th scope="col">Modelo RMSE</th>
            <th scope="col">Repetir MAE</th>
            <th scope="col">Repetir RMSE</th>
          </tr>
        </thead>
        <tbody>
          @for (f of filas(); track f.h) {
            <tr>
              <th scope="row">{{ f.h }}</th>
              <td [class.mejor]="f.e.modelo.mae <= f.e.base_persistencia.mae">{{ f.e.modelo.mae }}</td>
              <td [class.mejor]="f.e.modelo.rmse <= f.e.base_persistencia.rmse">{{ f.e.modelo.rmse }}</td>
              <td [class.mejor]="f.e.base_persistencia.mae < f.e.modelo.mae">{{ f.e.base_persistencia.mae }}</td>
              <td [class.mejor]="f.e.base_persistencia.rmse < f.e.modelo.rmse">{{ f.e.base_persistencia.rmse }}</td>
            </tr>
          }
        </tbody>
      </table>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .marco { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    caption { text-align: left; font-weight: 600; padding-bottom: var(--espacio-2); }
    th, td { text-align: left; padding: var(--espacio-2) var(--espacio-3); border-bottom: 1px solid var(--borde); }
    thead th { color: var(--suave); font-size: var(--letra-etiqueta); }
    .mejor { font-weight: 700; color: var(--acento-texto); }
  `,
})
export class ErroresHorizonte {
  readonly titulo = input.required<string>();
  readonly errores = input.required<Record<string, Errores>>();
  protected readonly filas = computed(() =>
    Object.entries(this.errores())
      .map(([h, e]) => ({ h: Number(h), e }))
      .sort((a, b) => a.h - b.h),
  );
}
