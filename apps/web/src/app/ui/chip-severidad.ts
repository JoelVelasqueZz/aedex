import { Component, computed, input } from '@angular/core';
import type { SeveridadAlerta } from '../core/preferencias';

/** Octágono, triángulo, rombo y círculo: la severidad se distingue sin ver el color. */
const FORMAS: Record<SeveridadAlerta, { nombre: string; d: string; regla?: 'evenodd' }> = {
  // Octágono con un signo de exclamación calado
  CRITICA: { nombre: 'Crítica', d: 'M5 0h6l5 5v6l-5 5H5l-5-5V5zM6.75 3h2.5v6.5h-2.5zM6.75 11h2.5v2.5h-2.5z', regla: 'evenodd' },
  ALTA: { nombre: 'Alta', d: 'M8 1.5 15.5 14.5H.5z' },
  MEDIA: { nombre: 'Media', d: 'M8 .8 15.2 8 8 15.2.8 8z' },
  BAJA: { nombre: 'Baja', d: 'M8 1.5a6.5 6.5 0 1 1 0 13 6.5 6.5 0 0 1 0-13z' },
};

@Component({
  selector: 'app-chip-severidad',
  host: { '[class]': 'severidad().toLowerCase()' },
  template: `
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" [attr.data-forma]="severidad()">
      <path [attr.d]="forma().d" [attr.fill-rule]="forma().regla ?? null" fill="currentColor" />
    </svg>
    {{ forma().nombre }}
  `,
  styles: `
    :host { display: inline-flex; align-items: center; gap: var(--espacio-2); padding: var(--espacio-1) var(--espacio-3); border-radius: var(--radio-s); font-size: var(--letra-etiqueta); font-weight: 700; }
    svg { width: 11px; height: 11px; flex: none; }
    :host(.critica) svg { width: 14px; height: 14px; }
    :host(.critica) { background: var(--sev-critica-fondo); color: var(--sev-critica-texto); }
    :host(.critica) svg { color: var(--sev-critica); }
    :host(.alta) { background: var(--sev-alta-fondo); color: var(--sev-alta-texto); }
    :host(.alta) svg { color: var(--sev-alta); }
    :host(.media) { background: var(--sev-media-fondo); color: var(--sev-media-texto); }
    :host(.media) svg { color: var(--sev-media); }
    :host(.baja) { background: var(--sev-baja-fondo); color: var(--sev-baja-texto); }
    :host(.baja) svg { color: var(--sev-baja); }
  `,
})
export class ChipSeveridad {
  readonly severidad = input.required<SeveridadAlerta>();
  protected readonly forma = computed(() => FORMAS[this.severidad()]);
}
