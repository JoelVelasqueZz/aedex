import { booleanAttribute, Component, input } from '@angular/core';
import { CAJA, TRAZOS } from './curvas-trazos';

/** Las curvas de nivel de El Oro, muy tenues, detrás de la entrada. Con `trazar` se dibujan de la costa a la sierra. */
@Component({
  selector: 'ui-curvas',
  host: { 'aria-hidden': 'true', '[class.trazar]': 'trazar()' },
  template: `
    <svg [attr.viewBox]="caja" preserveAspectRatio="xMidYMid slice" focusable="false">
      @for (d of trazos; track $index) { <path [attr.d]="d" pathLength="1" [style.animation-delay.ms]="trazar() ? $index * 40 : null" /> }
    </svg>
  `,
  styles: `
    :host { position: absolute; inset: 0 0 auto 34%; height: 62%; color: var(--titulo); opacity: 0.13; pointer-events: none;
      -webkit-mask: var(--desvanecer), var(--desvanecer-lado); -webkit-mask-composite: source-in;
      mask: var(--desvanecer), var(--desvanecer-lado); mask-composite: intersect; }
    svg { display: block; width: 100%; height: 100%; }
    path { fill: none; stroke: currentColor; stroke-width: 1.3; stroke-linecap: round; }
    :host(.trazar) path { stroke-dasharray: 1 1.2; animation: trazar 900ms var(--curva) backwards; }
    @keyframes trazar { from { stroke-dashoffset: 1.1; } }
  `,
})
export class UiCurvas {
  readonly trazar = input(false, { transform: booleanAttribute });
  protected readonly caja = CAJA;
  protected readonly trazos = TRAZOS;
}
