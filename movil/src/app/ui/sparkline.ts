import { Component, computed, input } from '@angular/core';

/** Línea de tendencia en SVG propio, sin librerías: la última semana lleva un punto. */
@Component({
  selector: 'ui-sparkline',
  template: `
    @if (puntos(); as p) {
      <div class="ui-sparkline" role="img" [attr.aria-label]="etiqueta()">
        <svg viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden="true">
          <path class="ui-sparkline__area" [attr.d]="p.area" />
          <path class="ui-sparkline__linea" [attr.d]="p.linea" vector-effect="non-scaling-stroke" />
        </svg>
        <!-- Fuera del SVG, que se estira a lo ancho: dentro, el círculo saldría aplastado -->
        <span class="ui-sparkline__punto" [style.left.%]="p.x" [style.top.%]="p.y"></span>
      </div>
    }
  `,
})
export class UiSparkline {
  readonly valores = input.required<number[]>();
  readonly etiqueta = input('Tendencia de las últimas semanas');

  protected readonly puntos = computed(() => {
    const v = this.valores();
    if (v.length < 2) return null;
    const [min, max] = [Math.min(...v), Math.max(...v)];
    const alto = max === min ? 1 : max - min;
    const xy = v.map((n, i) => [6 + (i * 108) / (v.length - 1), 38 - ((n - min) / alto) * 32] as const);
    const linea = xy.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
    const [x, y] = xy[xy.length - 1];
    return { linea, area: `${linea} L114 44 L6 44 Z`, x: (x / 120) * 100, y: (y / 44) * 100 };
  });
}
