import { Component, computed, input } from '@angular/core';

const ALTO = 128;
const ARRIBA = 24;
const ABAJO = 24;

/**
 * Línea con un punto por semana. Las posiciones horizontales van en %, sin `viewBox`,
 * para que la letra conserve su tamaño a cualquier ancho.
 */
@Component({
  selector: 'app-serie-semanal',
  template: `
    <p class="nombre">{{ nombre() }}</p>
    <svg width="100%" [attr.height]="alto" aria-hidden="true" focusable="false">
      <line class="base" x1="0" x2="100%" [attr.y1]="alto - abajo" [attr.y2]="alto - abajo" />
      @for (p of puntos(); track $index; let i = $index) {
        @if (i) {
          <line class="trazo" [attr.x1]="puntos()[i - 1].x" [attr.y1]="puntos()[i - 1].y" [attr.x2]="p.x" [attr.y2]="p.y" />
        }
      }
      @for (p of puntos(); track $index) {
        <svg [attr.x]="p.x" [attr.y]="p.y" overflow="visible">
          <path [attr.d]="marca()" />
          <text class="valor" y="-8">{{ p.valor }}</text>
        </svg>
        <text class="eje" [attr.x]="p.x" [attr.y]="alto - 6">{{ p.etiqueta }}</text>
      }
    </svg>
  `,
  styles: `
    :host { display: block; }
    p { margin: 0; font-weight: 600; }
    svg { display: block; overflow: visible; }
    .base { stroke: var(--borde); }
    .trazo { stroke: var(--acento); stroke-width: 2; }
    path { fill: var(--acento); }
    text { text-anchor: middle; font-size: var(--letra-etiqueta); }
    .valor { fill: var(--texto); }
    .eje { fill: var(--suave); }
  `,
})
export class SerieSemanal {
  readonly nombre = input.required<string>();
  readonly datos = input.required<{ etiqueta: string; valor: number }[]>();
  /** Cada serie, con su forma de punto. */
  readonly forma = input<'circulo' | 'rombo'>('circulo');

  protected readonly alto = ALTO;
  protected readonly abajo = ABAJO;
  protected readonly marca = computed(() =>
    this.forma() === 'rombo' ? 'M0-5 5 0 0 5-5 0Z' : 'M-4 0a4 4 0 1 0 8 0a4 4 0 1 0-8 0Z',
  );
  protected readonly puntos = computed(() => {
    const lista = this.datos();
    const max = Math.max(1, ...lista.map((d) => d.valor));
    const util = ALTO - ARRIBA - ABAJO;
    return lista.map((d, i) => ({
      ...d,
      x: `${(((i + 0.5) / lista.length) * 100).toFixed(2)}%`,
      y: Math.round(ARRIBA + (1 - d.valor / max) * util),
    }));
  });
}
