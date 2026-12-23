import { Component, computed, input } from '@angular/core';
import type { SeveridadAlerta } from '../../core/preferencias';
import { ChipSeveridad } from '../chip-severidad';

export interface Barra {
  nombre: string;
  valor: number;
  /** Con severidad, el nombre es su chip (forma y texto) y la barra toma su color. */
  severidad?: SeveridadAlerta;
  /** Cómo se escribe el valor, si no es el número tal cual. */
  texto?: string;
  /** Línea bajo la barra. */
  detalle?: string;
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
        <span class="valor">{{ f.texto ?? f.valor }}</span>
        @if (f.detalle) {
          <span class="detalle">{{ f.detalle }}</span>
        }
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); }
    .fila { display: grid; grid-template-columns: 112px minmax(0, 1fr) minmax(48px, max-content); align-items: center; gap: var(--espacio-3); }
    .nombre { overflow-wrap: anywhere; }
    .valor { text-align: right; font-variant-numeric: tabular-nums; font-weight: 600; }
    .detalle { grid-column: 1 / -1; color: var(--suave); font-size: var(--letra-etiqueta); }
    rect { fill: var(--serie-1); transform-origin: left; animation: crecer 700ms cubic-bezier(0.16, 1, 0.3, 1) both; transition: width 500ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes crecer { from { transform: scaleX(0); } }
    rect.critica { fill: var(--sev-critica); }
    rect.alta { fill: var(--sev-alta); }
    rect.media { fill: var(--sev-media); }
    rect.baja { fill: var(--sev-baja); }
  `,
})
export class Barras {
  readonly filas = input.required<Barra[]>();
  /** Valor que llena la barra; sin él, el mayor de las filas. */
  readonly maximo = input(0);
  private readonly max = computed(() => this.maximo() || Math.max(1, ...this.filas().map((f) => f.valor)));
  protected readonly largo = (v: number) => `${((v / this.max()) * 100).toFixed(1)}%`;
}
