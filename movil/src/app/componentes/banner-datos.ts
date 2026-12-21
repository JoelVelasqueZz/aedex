import { Component, computed, inject } from '@angular/core';
import { Frescura, fechaCorta } from '../core/frescura';
import { Red } from '../core/red';
import { UiBanner } from '../ui';

/** Sin señal, dice de qué momento son los datos que se ven. Con señal no aparece. */
@Component({
  selector: 'app-banner-datos',
  imports: [UiBanner],
  styles: ':host { display: block; }',
  template: `
    @if (texto(); as t) {
      <ui-banner tono="sinred" titulo="Sin conexión">{{ t }}</ui-banner>
    }
  `,
})
export class BannerDatos {
  private readonly red = inject(Red);
  private readonly frescura = inject(Frescura);
  readonly texto = computed(() => {
    if (this.red.conectado()) return '';
    const f = this.frescura.fecha();
    return f ? `Estás viendo datos guardados el ${fechaCorta(f)}. Se actualizan al volver la señal.` : 'Estás viendo lo último que quedó guardado.';
  });
}
