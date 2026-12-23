import { Component, inject, output } from '@angular/core';
import { Graficos } from '../core/graficos';

/** Pregunta si se quiere el modo ligero. La región existe antes que el texto para que se lea al aparecer. */
@Component({
  selector: 'app-aviso-graficos',
  template: `
    <div aria-live="polite">
      @if (graficos.avisando()) {
        <div class="caja">
          <p>El 3D va lento en este equipo</p>
          <button type="button" class="si" (click)="graficos.responder(true); ligero.emit()">Usar modo ligero</button>
          <button type="button" class="no" (click)="graficos.responder(false)">Seguir así</button>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; pointer-events: none; }
    .caja { display: inline-flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-1) var(--espacio-3); padding: var(--espacio-1) var(--espacio-2) var(--espacio-1) var(--espacio-4); border: 1px solid var(--borde); border-radius: var(--radio-l); background: var(--superficie); color: var(--texto); box-shadow: var(--sombra-alta); pointer-events: auto; animation: asomar 320ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes asomar { from { opacity: 0; translate: 0 8px; } }
    p { margin: 0; font-weight: 600; }
    button { padding: 0 var(--espacio-3); border-color: transparent; background: transparent; }
    .si { color: var(--acento-texto); }
    .no { color: var(--suave); }
    button:hover { background: var(--acento-fondo); }
  `,
})
export class AvisoGraficos {
  protected readonly graficos = inject(Graficos);
  /** Eligió el modo ligero: quien muestra el 3D lo quita ya. */
  readonly ligero = output<void>();
}
