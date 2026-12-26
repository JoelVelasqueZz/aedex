import { Component, computed, input, model } from '@angular/core';
import { Cifra } from '../cifra';

/**
 * Una medida por semana, en barras o en área. Las posiciones horizontales van en %, sin `viewBox`,
 * para que la letra conserve su tamaño a cualquier ancho. Dos series con la misma `activa` comparten cursor.
 */
@Component({
  selector: 'app-serie-semanal',
  imports: [Cifra],
  host: { '[class]': 'forma()' },
  template: `
    @let v = vista();
    <p class="nombre">
      <span>{{ nombre() }}</span>
      @if (v.vista; as p) {
        @if (reposo() && activa() === null) {
          <span class="suave">{{ reposo() }}</span>
        } @else {
          <span class="cifra valor"><app-cifra [valor]="p.valor" /></span>
          <span class="suave">{{ prefijo() }}{{ p.etiqueta }}{{ v.cambio }}</span>
        }
      }
    </p>
    <div class="lienzo" [style.height.px]="alto()" (pointermove)="mover($event)" (pointerdown)="mover($event)" (pointerleave)="activa.set(null)">
      <svg width="100%" height="100%" focusable="false" aria-hidden="true">
        <line class="base" x1="0" x2="100%" y1="100%" y2="100%" />
        @if (forma() === 'area') {
          <svg class="area" x="0" y="0" width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
            <path class="trazo" [attr.d]="v.linea" />
          </svg>
        }
      </svg>
      @if (forma() === 'area') {
        <div class="relleno" [style.clip-path]="v.recorte"></div>
      }
      @if (v.media !== null) {
        <span class="media" [style.bottom.%]="v.media"></span>
      }
      @for (p of v.puntos; track $index) {
        <div class="paso" [class.activo]="$index === v.i" [class.parcial]="parcial() && $last" [style.left.%]="p.x" [style.width.%]="v.ancho" [style.--turno]="$index">
          @if (forma() === 'barras') {
            <span class="barra" [style.height.%]="p.alto"></span>
          } @else {
            <span class="punto" [style.bottom.%]="p.alto"></span>
          }
          @if (p.esMayor && $index !== v.i) {
            <span class="mayor" [style.bottom.%]="p.alto">{{ p.valor.toLocaleString('es-EC') }}</span>
          }
        </div>
      }
    </div>
    @if (eje()) {
      <div class="eje" aria-hidden="true">
        @for (p of v.puntos; track $index) {
          <span [class.activo]="$index === v.i">{{ p.etiqueta }}</span>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; min-width: 0; }
    p { display: flex; align-items: baseline; gap: var(--espacio-2); margin: 0 0 var(--espacio-3); font-weight: 600; }
    .nombre > span:first-child { min-width: 64px; }
    .valor { color: var(--titulo); font-size: var(--letra-seccion); line-height: 1; }
    .suave { font-weight: 400; }
    .lienzo { position: relative; touch-action: pan-y; }
    svg { position: absolute; inset: 0; display: block; overflow: visible; }
    .base { stroke: var(--borde-control); }
    .trazo { fill: none; stroke: var(--serie-1); stroke-width: 2.5; stroke-linejoin: round; stroke-linecap: round; vector-effect: non-scaling-stroke; }
    .relleno { position: absolute; inset: 0; background: var(--serie-1-area); }
    :host(.area) svg.area, .relleno { animation: descubrir 900ms cubic-bezier(0.3, 0.7, 0.2, 1) both; }
    @keyframes descubrir { from { mask-position: 100% 0; opacity: 0; translate: 0 12px; } }
    .paso { position: absolute; top: 0; bottom: 0; translate: -50% 0; }
    .paso::before { content: ''; position: absolute; inset: calc(var(--espacio-2) * -1) 0 0; border-radius: var(--radio-s) var(--radio-s) 0 0; background: var(--acento-fondo); opacity: 0; transition: opacity 120ms ease; }
    .paso.activo::before { opacity: 0.55; }
    /* La cifra más alta se lee entera aunque la semana de al lado esté resaltada */
    .paso:has(.mayor) { z-index: 1; }
    .barra { position: absolute; left: 18%; right: 18%; bottom: 0; min-height: 1px; border-radius: var(--radio-s) var(--radio-s) 0 0; background: var(--serie-tenue); transform-origin: bottom; transition: background-color var(--transicion), height 480ms cubic-bezier(0.16, 1, 0.3, 1); animation: crecer 640ms cubic-bezier(0.16, 1, 0.3, 1) both; animation-delay: calc(var(--turno) * 32ms); }
    @keyframes crecer { from { transform: scaleY(0); } }
    .activo .barra { background: var(--serie-1); }
    .parcial .barra { border: 2px dashed var(--serie-1); border-bottom: 0; background: var(--acento-fondo); }
    .punto { position: absolute; left: 50%; width: 12px; height: 12px; translate: -50% 50%; border: 2.5px solid var(--superficie); border-radius: 50%; background: var(--serie-1); scale: 0; transition: scale 160ms ease; }
    .activo .punto { scale: 1; }
    .media { position: absolute; right: 0; left: 0; border-top: 1px dashed var(--borde-control); }
    .mayor { position: absolute; left: 50%; translate: -50% 0; padding-bottom: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); font-weight: 600; }
    .eje { display: flex; margin-top: var(--espacio-2); color: var(--suave); font-size: var(--letra-detalle); }
    .eje span { flex: 1; min-width: 0; text-align: center; }
    .eje .activo { color: var(--titulo); font-weight: 700; }
    @media (max-width: 35em) { .eje :is(span:nth-child(even):not(.activo), span:has(+ .activo), .activo + span) { visibility: hidden; } }
  `,
})
export class SerieSemanal {
  readonly nombre = input.required<string>();
  readonly datos = input.required<{ etiqueta: string; valor: number }[]>();
  readonly forma = input<'barras' | 'area'>('barras');
  readonly alto = input(112);
  /** Con dos series apiladas, las semanas se escriben solo bajo la segunda. */
  readonly eje = input(true);
  /** La última semana no ha terminado: se dibuja distinta y no se compara. */
  readonly parcial = input(false);
  /** Lo que precede a la semana señalada si el eje solo lleva números. */
  readonly prefijo = input('');
  /** Qué se lee sin señalar ninguna semana, si la última ya está dicha en otro sitio. */
  readonly reposo = input('');
  readonly promedio = input<number | null>(null);
  /** Semana señalada, compartida entre series; sin ninguna se lee la última. */
  readonly activa = model<number | null>(null);

  protected readonly vista = computed(() => {
    const lista = this.datos();
    const max = Math.max(1, ...lista.map((d) => d.valor));
    // Con dos iguales, la más nueva: si es la señalada, su cifra ya está arriba y no se repite
    const mayor = lista.map((d) => d.valor).lastIndexOf(max);
    const puntos = lista.map((d, i) => ({ ...d, x: ((i + 0.5) / lista.length) * 100, alto: (d.valor / max) * 88, esMayor: i === mayor }));
    const i = Math.min(this.activa() ?? lista.length - 1, lista.length - 1);
    const vertices = puntos.map((p) => `${p.x.toFixed(2)}% ${(100 - p.alto).toFixed(2)}%`);
    const cambio = i > 0 ? lista[i].valor - lista[i - 1].valor : null;
    return {
      puntos,
      i,
      vista: puntos[i],
      media: this.promedio() === null ? null : (this.promedio()! / max) * 88,
      ancho: 100 / Math.max(1, lista.length),
      cambio: this.parcial() && i === lista.length - 1 ? ', hasta hoy' : cambio === null ? '' : cambio === 0 ? ', igual que la anterior' : `, ${Math.abs(cambio)} ${cambio > 0 ? 'más' : 'menos'} que la anterior`,
      linea: puntos.map((p, n) => `${n ? 'L' : 'M'}${p.x.toFixed(2)} ${(100 - p.alto).toFixed(2)}`).join(''),
      recorte: puntos.length ? `polygon(${puntos[0].x}% 100%, ${vertices.join(', ')}, ${puntos.at(-1)!.x}% 100%)` : '',
    };
  });

  protected mover(e: PointerEvent): void {
    const { left, width } = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const n = this.datos().length;
    if (width && n) this.activa.set(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - left) / width) * n))));
  }
}
