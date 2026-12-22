import { booleanAttribute, Component, computed, input } from '@angular/core';

/** Tarjeta: agrupa un bloque. `lista` es para filas que llevan su propio relleno. */
@Component({
  selector: 'ui-tarjeta',
  template: `
    @if (titulo()) {
      <h2 class="ui-tarjeta__titulo">{{ titulo() }}</h2>
    }
    <ng-content />
  `,
  host: { '[class]': 'clases()' },
})
export class UiTarjeta {
  readonly titulo = input('');
  readonly destacada = input(false, { transform: booleanAttribute });
  readonly lista = input(false, { transform: booleanAttribute });

  protected readonly clases = computed(
    () => `ui-tarjeta${this.destacada() ? ' ui-tarjeta--destacada' : ''}${this.lista() ? ' ui-tarjeta--lista' : ''}`,
  );
}
