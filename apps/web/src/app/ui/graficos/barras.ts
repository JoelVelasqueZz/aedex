import { Component, computed, input } from '@angular/core';
import type { SeveridadAlerta } from '../../core/preferencias';
import { ChipSeveridad } from '../chip-severidad';

export interface Barra {
  nombre: string;
  valor: number;
  /** Con severidad, el nombre es su chip (forma y texto) y la barra toma su color. */
  severidad?: SeveridadAlerta;
}

@Component({
  selector: 'app-barras',
  imports: [ChipSeveridad],
  template: `
    @for (f of filas(); track f.nombre) {
      <div class="fila">
        @if (f.severidad) {
          <span><app-chip-severidad [severidad]="f.severidad" /></span>
        } @else {
          <span class="nombre">{{ f.nombre }}</span>
        }
        <svg width="100%" height="12" aria-hidden="true" focusable="false">
          <rect [attr.class]="f.severidad?.toLowerCase() ?? ''" height="12" rx="4" [attr.width]="largo(f.valor)" />
        </svg>
        <span class="valor">{{ f.valor }}</span>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); }
    .fila { display: grid; grid-template-columns: 112px minmax(0, 1fr) 48px; align-items: center; gap: var(--espacio-3); }
    .nombre { overflow-wrap: anywhere; }
    .valor { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    rect { fill: var(--acento); }
    rect.critica { fill: var(--sev-critica); }
    rect.alta { fill: var(--sev-alta); }
    rect.media { fill: var(--sev-media); }
    rect.baja { fill: var(--sev-baja); }
  `,
})
export class Barras {
  readonly filas = input.required<Barra[]>();
  private readonly max = computed(() => Math.max(1, ...this.filas().map((f) => f.valor)));
  protected readonly largo = (v: number) => `${((v / this.max()) * 100).toFixed(1)}%`;
}
