import { Component, computed, input } from '@angular/core';
import { Icono } from '../../../ui/icono';
import { Nivel, NOMBRE_NIVEL, NOMBRE_TENDENCIA, Tendencia } from './tipos';

/** Nivel y tendencia, cada uno con su texto (no solo color). El medidor es el mismo de las alertas. */
@Component({
  selector: 'app-chip-riesgo',
  imports: [Icono],
  template: `
    <span class="nivel" [attr.data-nivel]="nivel()">
      <svg viewBox="0 0 19 14" aria-hidden="true" focusable="false">
        @for (i of [0, 1, 2, 3]; track i) {
          <rect [attr.x]="i * 5" [attr.y]="10 - i * 3" width="4" [attr.height]="4 + i * 3" rx="1" [class.lleno]="i < pasos()" />
        }
      </svg>
      {{ corto() ? '' : 'Riesgo: ' }}{{ nombre() }}
    </span>
    @if (tendencia(); as t) {
      <span class="tendencia"><app-icono [nombre]="t === 'SUBE' ? 'sube' : t === 'BAJA' ? 'baja' : 'igual'" />{{ nombreTendencia(t) }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; gap: var(--espacio-1) var(--espacio-4); align-items: center; }
    span { display: inline-flex; align-items: center; gap: var(--espacio-2); font-weight: 600; white-space: nowrap; }
    svg { flex: none; width: 19px; height: 14px; }
    rect { fill: currentColor; opacity: 0.2; }
    .lleno { opacity: 1; }
    .tendencia { color: var(--suave); }
    [data-nivel='BAJO'] { color: var(--sev-baja-texto); }
    [data-nivel='MEDIO'] { color: var(--sev-media-texto); }
    [data-nivel='ALTO'] { color: var(--sev-alta-texto); }
    [data-nivel='MUY_ALTO'] { color: var(--sev-critica-texto); }
    [data-nivel='SIN_DATOS'] { color: var(--suave); }
  `,
})
export class ChipRiesgo {
  readonly nivel = input.required<Nivel>();
  readonly tendencia = input<Tendencia | null>(null);
  /** En una tabla, la columna ya dice que es el riesgo. */
  readonly corto = input(false);
  protected readonly pasos = computed(() => ['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'].indexOf(this.nivel()) + 1);
  protected readonly nombre = computed(() => NOMBRE_NIVEL[this.nivel()]);
  protected readonly nombreTendencia = (t: Tendencia) => NOMBRE_TENDENCIA[t];
}
