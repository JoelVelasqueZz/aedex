import { booleanAttribute, Component, input } from '@angular/core';

/**
 * La marca, con los mismos trazos que en el panel (web/src/app/ui/logo.ts): una loma que es una A y el agua.
 * Con `dibujar` se traza una vez, primero la loma y luego el agua; con `onda` el agua se mueve una vez.
 */
@Component({
  selector: 'ui-logo',
  host: { '[class.dibujar]': 'dibujar()', '[class.onda]': 'onda()' },
  template: `
    <svg viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path class="loma" pathLength="1" d="M3.6 27.2C8 21.4 9.4 5 15.7 5c6.4 0 6.9 14.6 12.7 22.2" />
      <path class="fina" pathLength="1" d="M19.6 4.3c4.5 2.5 5 10.6 9 16.4" />
      <path class="agua" pathLength="1" d="M10.6 20.9c1.9-1.7 3.6-1.7 5.4 0s3.6 1.7 5.6 0" />
    </svg>
  `,
  styles: `
    :host { display: inline-flex; flex: none; width: 32px; height: 32px; color: inherit; }
    svg { width: 100%; height: 100%; overflow: visible; }
    path { fill: none; stroke: currentColor; stroke-width: 3; stroke-linecap: round; }
    .fina { stroke-width: 1.5; opacity: 0.6; }
    .agua { stroke: var(--marca-oro); stroke-width: 2.8; }
    :host(.dibujar) path { stroke-dasharray: 1 1.4; animation: dibujar 480ms var(--curva) backwards; }
    :host(.dibujar) .fina { animation-delay: 220ms; }
    :host(.dibujar) .agua { animation-duration: 320ms; animation-delay: 460ms; }
    :host(.onda) .agua { animation: onda 360ms ease-in-out; }
    @keyframes dibujar { from { stroke-dashoffset: 1.2; } }
    @keyframes onda {
      50% { d: path('M10.6 20.9c1.9 1.7 3.6 1.7 5.4 0s3.6-1.7 5.6 0'); }
    }
  `,
})
export class UiLogo {
  readonly dibujar = input(false, { transform: booleanAttribute });
  readonly onda = input(false, { transform: booleanAttribute });
}
