import { Component, DestroyRef, effect, inject, input, signal, untracked } from '@angular/core';
import { conMovimiento } from '../core/movimiento';

const DURA = 750;

/** Un número que cuenta hasta su valor al aparecer o al cambiar. */
@Component({
  selector: 'app-cifra',
  template: `{{ formato(visto()) }}`,
  styles: `:host { font-variant-numeric: tabular-nums; }`,
})
export class Cifra {
  readonly valor = input.required<number>();
  readonly decimales = input(0);
  protected readonly visto = signal(0);
  private cuadro = 0;

  constructor() {
    effect(() => {
      const hasta = this.valor();
      const desde = untracked(this.visto);
      cancelAnimationFrame(this.cuadro);
      if (!conMovimiento() || document.hidden) return this.visto.set(hasta);
      const inicio = performance.now();
      const paso = (ahora: number) => {
        const t = Math.min(1, Math.max(0, (ahora - inicio) / DURA));
        this.visto.set(t === 1 ? hasta : desde + (hasta - desde) * (1 - (1 - t) ** 4));
        if (t < 1) this.cuadro = requestAnimationFrame(paso);
      };
      this.cuadro = requestAnimationFrame(paso);
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.cuadro));
  }

  protected formato(n: number): string {
    return new Intl.NumberFormat('es-EC', { maximumFractionDigits: this.decimales() }).format(n);
  }
}
