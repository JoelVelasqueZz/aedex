import { Component, computed, input } from '@angular/core';
import type { SeveridadAlerta } from '../core/preferencias';

/** Medidor de cuatro pasos: la gravedad se lee por cuántos van llenos, no solo por el color. */
export const NIVELES_SEVERIDAD: Record<SeveridadAlerta, { nombre: string; pasos: number }> = {
  CRITICA: { nombre: 'Crítica', pasos: 4 },
  ALTA: { nombre: 'Alta', pasos: 3 },
  MEDIA: { nombre: 'Media', pasos: 2 },
  BAJA: { nombre: 'Baja', pasos: 1 },
};

@Component({
  selector: 'app-chip-severidad',
  host: { '[class]': 'severidad().toLowerCase()' },
  template: `
    <svg viewBox="0 0 19 14" aria-hidden="true" focusable="false" [attr.data-forma]="severidad()">
      @for (i of [0, 1, 2, 3]; track i) {
        <rect [attr.x]="i * 5" [attr.y]="10 - i * 3" width="4" [attr.height]="4 + i * 3" rx="1" [class.lleno]="i < nivel().pasos" />
      }
    </svg>
    {{ nombre() || nivel().nombre }}
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: var(--espacio-2); font-weight: 600; white-space: nowrap; }
    svg { width: 19px; height: 14px; flex: none; }
    rect { fill: currentColor; opacity: 0.2; }
    .lleno { opacity: 1; }
    :host(.critica) { color: var(--sev-critica-texto); }
    :host(.critica) .lleno { fill: var(--sev-critica); }
    :host(.alta) { color: var(--sev-alta-texto); }
    :host(.alta) .lleno { fill: var(--sev-alta); }
    :host(.media) { color: var(--sev-media-texto); }
    :host(.media) .lleno { fill: var(--sev-media); }
    :host(.baja) { color: var(--sev-baja-texto); }
    :host(.baja) .lleno { fill: var(--sev-baja); }
  `,
})
export class ChipSeveridad {
  readonly severidad = input.required<SeveridadAlerta>();
  /** Otro texto para el mismo nivel, como «Críticas» en un grupo. */
  readonly nombre = input('');
  protected readonly nivel = computed(() => NIVELES_SEVERIDAD[this.severidad()]);
}
