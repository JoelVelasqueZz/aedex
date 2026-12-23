import { Component, DestroyRef, inject, output } from '@angular/core';
import { Icono } from './icono';

export const DURACION_AVISO_MS = 8_000;

/** Aviso discreto; la región `aria-live` la pone quien lo usa, para que exista antes que el texto. */
@Component({
  selector: 'app-aviso-flotante',
  imports: [Icono],
  template: `
    <div class="texto"><ng-content /></div>
    <button type="button" class="cerrar" aria-label="Cerrar aviso" (click)="cerrar.emit()"><app-icono nombre="cerrar" /></button>
  `,
  styles: `
    :host { display: flex; align-items: flex-start; gap: var(--espacio-3); width: min(360px, 100%); padding: var(--espacio-4); background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra-alta); animation: bajar 420ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes bajar { from { opacity: 0; translate: 0 -16px; } }
    .texto { flex: 1; min-width: 0; }
    .cerrar { display: inline-flex; align-items: center; justify-content: center; width: var(--control); padding: 0; flex: none; }
  `,
})
export class AvisoFlotante {
  readonly cerrar = output<void>();

  constructor() {
    const reloj = setTimeout(() => this.cerrar.emit(), DURACION_AVISO_MS);
    inject(DestroyRef).onDestroy(() => clearTimeout(reloj));
  }
}
