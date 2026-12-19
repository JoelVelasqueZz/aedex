import { Component, computed, input } from '@angular/core';
import { Icono } from '../../../ui/icono';
import { Nivel, NOMBRE_NIVEL, NOMBRE_TENDENCIA, Tendencia } from './tipos';

/** Nivel y tendencia, cada uno con su texto (no solo color). */
@Component({
  selector: 'app-chip-riesgo',
  imports: [Icono],
  template: `
    <span class="nivel" [attr.data-nivel]="nivel()">Riesgo: {{ nombre() }}</span>
    @if (tendencia(); as t) {
      <span class="tendencia"><app-icono [nombre]="t === 'SUBE' ? 'sube' : t === 'BAJA' ? 'baja' : 'igual'" />{{ nombreTendencia(t) }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex-wrap: wrap; gap: var(--espacio-2); align-items: center; }
    span { display: inline-flex; align-items: center; gap: var(--espacio-1); padding: var(--espacio-1) var(--espacio-3); border-radius: var(--radio-s); font-weight: 600; }
    .tendencia { border: 1px solid var(--borde); }
    [data-nivel='BAJO'] { background: var(--sev-baja-fondo); color: var(--sev-baja-texto); }
    [data-nivel='MEDIO'] { background: var(--sev-media-fondo); color: var(--sev-media-texto); }
    [data-nivel='ALTO'] { background: var(--sev-alta-fondo); color: var(--sev-alta-texto); }
    [data-nivel='MUY_ALTO'] { background: var(--sev-critica-fondo); color: var(--sev-critica-texto); }
    [data-nivel='SIN_DATOS'] { border: 1px dashed var(--borde-control); color: var(--suave); }
  `,
})
export class ChipRiesgo {
  readonly nivel = input.required<Nivel>();
  readonly tendencia = input<Tendencia | null>(null);
  protected readonly nombre = computed(() => NOMBRE_NIVEL[this.nivel()]);
  protected readonly nombreTendencia = (t: Tendencia) => NOMBRE_TENDENCIA[t];
}
