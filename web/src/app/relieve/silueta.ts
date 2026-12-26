import { Component, computed, input, output, signal } from '@angular/core';
import { ParteCanton, fraseParte, nivelParte } from '../core/partes';
import { CantonGeo, Territorio, cargarTerritorio, trazado } from './datos-relieve';

/** Los 14 cantones como piezas con volumen; cada uno sube al pasar el cursor y se puede elegir. */
@Component({
  selector: 'app-silueta',
  template: `
    @if (territorio(); as t) {
      <svg [attr.viewBox]="marco()" role="group" aria-label="Cantones de El Oro">
        <defs>
          <pattern id="trama-sin" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect class="p-sin" width="4" height="4" /><rect class="raya" width="1.3" height="4" />
          </pattern>
          <pattern id="trama-encima" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect class="p-sin velo" width="4" height="4" /><rect class="raya" width="1.3" height="4" />
          </pattern>
          <pattern id="relieve-oro" patternUnits="userSpaceOnUse" [attr.width]="medida().ancho" [attr.height]="medida().alto">
            <image href="relieve/sombra.webp" [attr.width]="medida().ancho" [attr.height]="medida().alto" preserveAspectRatio="none" />
          </pattern>
        </defs>
        <path class="sombra" [attr.d]="todo()" transform="translate(0 3)" />
        <path class="canto" [attr.d]="todo()" transform="translate(0 1.4)" />
        @for (c of cantones(); track c.id) {
          <g class="canton" [class.elegido]="c.id === elegido()" [class.guia]="c.nombre === destacado()" [class.quieto]="c.nivel === 'sin'" [style.--turno]="$index" role="button" tabindex="0" [attr.aria-label]="c.nombre + ': ' + c.frase" (click)="elegir.emit(c.id)" (keydown.enter)="elegir.emit(c.id)" (pointerenter)="encima.set(c.id)" (pointerleave)="encima.set(null)" (focus)="encima.set(c.id)" (blur)="encima.set(null)">
            <path [attr.d]="c.d" [class]="'p-' + c.nivel" [attr.fill]="c.nivel === 'sin' ? 'url(#trama-sin)' : null" />
          </g>
        }
        <path class="relieve" [attr.d]="todo()" fill="url(#relieve-oro)" />
        <!-- El relieve borraría la trama: donde no hay datos se vuelve a poner encima -->
        <g class="sin-datos">
          @for (c of cantones(); track c.id) {
            @if (c.nivel === 'sin') {
              <path [attr.d]="c.d" fill="url(#trama-encima)" />
            }
          }
        </g>
      </svg>
      <p class="lectura" aria-hidden="true">
        @if (visto(); as v) {
          <strong>{{ v.nombre }}</strong> {{ v.frase }}@if (notas().get(v.nombre); as nota) {: {{ nota }}}
        }
      </p>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-width: 0; }
    svg { display: block; width: 100%; max-height: 400px; overflow: visible; }
    .sombra { fill: var(--marca-fondo); opacity: 0.2; filter: blur(3px); }
    .canto { fill: var(--canto); }
    .canton { cursor: pointer; outline: none; transition: translate 240ms cubic-bezier(0.16, 1, 0.3, 1); animation: posar 560ms cubic-bezier(0.16, 1, 0.3, 1) both; animation-delay: calc(var(--turno) * 28ms); }
    @keyframes posar { from { opacity: 0; translate: 0 -14px; } }
    .canton path { stroke: var(--superficie); stroke-width: 0.45; stroke-linejoin: round; transition: fill 400ms ease; }
    .canton:hover, .canton:focus-visible, .canton.elegido { translate: 0 -2.5px; }
    .canton:hover path, .canton:focus-visible path, .canton.elegido path { stroke: var(--titulo); stroke-width: 1; }
    .canton.guia path { stroke: var(--titulo); stroke-width: 0.8; }
    .relieve { pointer-events: none; mix-blend-mode: soft-light; opacity: 0.85; animation: aparecer 900ms ease 500ms both; }
    @keyframes aparecer { from { opacity: 0; } }
    .sin-datos { pointer-events: none; animation: aparecer 900ms ease 500ms both; }
    .velo { fill-opacity: 0.6; }
    .canton.quieto { translate: none; }
    .p-0 { fill: var(--tono-0); }
    .p-1 { fill: var(--tono-1); }
    .p-2 { fill: var(--tono-2); }
    .p-3 { fill: var(--tono-3); }
    rect.p-sin { fill: var(--hundido); }
    .raya { fill: var(--parte-sin); }
    .lectura { min-height: 1.5em; margin: var(--espacio-2) 0 0; color: var(--suave); text-align: center; }
    .lectura strong { color: var(--titulo); }
  `,
})
export class Silueta {
  /** Por nombre de cantón. */
  readonly partes = input.required<ReadonlyMap<string, ParteCanton>>();
  /** Lo que aclara la cifra de un cantón, por nombre. */
  readonly notas = input<ReadonlyMap<string, string>>(new Map());
  readonly elegido = input<string | null>(null);
  /** El que se comenta cuando no se señala ninguno. */
  readonly destacado = input<string | null>(null);
  readonly elegir = output<string>();

  protected readonly territorio = signal<Territorio | null>(null);
  protected readonly encima = signal<string | null>(null);
  private readonly dibujos = computed(() => {
    const t = this.territorio();
    // Los islotes de pocas hectáreas a esta escala son motas sueltas
    const visibles = (c: CantonGeo) => ({ ...c, poligonos: c.poligonos.filter((p) => p[0].length > 8) });
    return t ? t.cantones.map((c) => ({ id: c.id, nombre: c.nombre, d: trazado(visibles(c), t.relieve) })) : [];
  });
  protected readonly todo = computed(() => this.dibujos().map((c) => c.d).join(''));
  /** El recorte incluye mar y vecinos; aquí solo interesa la provincia. */
  protected readonly marco = computed(() => {
    const n = this.todo().match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [];
    const [xs, ys] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)];
    const [x, y] = [Math.min(...xs) - 3, Math.min(...ys) - 4];
    return `${x} ${y} ${Math.max(...xs) + 3 - x} ${Math.max(...ys) + 9 - y}`;
  });
  protected readonly medida = computed(() => {
    const r = this.territorio()!.relieve;
    return { ancho: (r.este - r.oeste) * 100, alto: (r.norte - r.sur) * 100 };
  });
  protected readonly cantones = computed(() =>
    this.dibujos().map((c) => {
      const p = this.partes().get(c.nombre);
      return { ...c, nivel: nivelParte(p), frase: fraseParte(p) };
    }),
  );
  protected readonly visto = computed(() => {
    const id = this.encima();
    return this.cantones().find((c) => (id ? c.id === id : c.nombre === this.destacado()));
  });

  constructor() {
    // Es un apoyo: si no carga, el Resumen se entiende igual sin él
    cargarTerritorio().then((t) => this.territorio.set(t), () => {});
  }
}
