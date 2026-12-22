import { booleanAttribute, Component, input } from '@angular/core';

/** Marcador de carga: pulsa con suavidad (se detiene con «Reducir animaciones»). */
@Component({
  selector: 'ui-skeleton',
  template: '',
  host: {
    class: 'ui-skeleton',
    '[class.ui-skeleton--circulo]': 'circulo()',
    '[style.width]': 'ancho()',
    '[style.height]': 'alto()',
    'aria-hidden': 'true',
  },
})
export class UiSkeleton {
  readonly ancho = input('100%');
  readonly alto = input('16px');
  readonly circulo = input(false, { transform: booleanAttribute });
}
