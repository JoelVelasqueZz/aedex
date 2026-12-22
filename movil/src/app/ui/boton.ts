import { booleanAttribute, Component, computed, input } from '@angular/core';
import { vibrarToque } from '../inspeccion/tacto';

export type VarianteBoton = 'primario' | 'secundario' | 'suave' | 'texto' | 'peligro';

/**
 * Botón de la app: `<button uiBoton variante="secundario">`. Un solo botón principal por pantalla
 * (`principal`: 56 px y ancho completo). Toca con vibración suave si Ajustes la permite.
 */
@Component({
  selector: 'button[uiBoton]',
  template: '<ng-content />',
  host: { '[class]': 'clases()', '(click)': 'tocar()' },
})
export class UiBoton {
  readonly variante = input<VarianteBoton>('primario');
  readonly principal = input(false, { transform: booleanAttribute });
  readonly sinTacto = input(false, { transform: booleanAttribute });

  protected readonly clases = computed(
    () => `ui-boton ui-boton--${this.variante()}${this.principal() ? ' ui-boton--principal' : ''}`,
  );

  protected tocar(): void {
    if (!this.sinTacto()) void vibrarToque();
  }
}
