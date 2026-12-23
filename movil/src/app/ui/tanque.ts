import { Component, DestroyRef, booleanAttribute, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Agua } from './agua';

/** Medidas del dibujo, en px: el recipiente mide siempre lo mismo y la escala de al lado usa las mismas alturas. */
const ALTO = 168;
const ANCHO = 148;
const BASE = 151;
const RECORRIDO = 135;
const IZQUIERDA = 12;
const LADO = ANCHO - 2 * IZQUIERDA;
/** Puntos con los que se traza la superficie. */
const PUNTOS = 40;

/** Altura (0 a 1, desde arriba) a la que queda un nivel del tanque. */
export const alturaDeNivel = (nivel: number): number => (BASE - RECORRIDO * nivel) / ALTO;

/** La onda del logotipo, muy baja: se apaga hacia las paredes y sale recta hacia la palabra del nivel. */
const onda = (x: number): number => Math.sin(x * Math.PI * 4) * Math.sin(x * Math.PI) ** 0.8 * 1.8;

let siguiente = 0;

/**
 * El recipiente, solo en contorno. El agua sube una vez hasta su nivel y se queda quieta; al tocarla hace una onda
 * suave. Solo dibuja mientras algo se mueve. Con «sin datos» está tapado y rayado: no se confunde con uno vacío.
 */
@Component({
  selector: 'ui-tanque',
  template: `
    <svg [attr.viewBox]="caja" aria-hidden="true" (pointerdown)="tocar($event)">
      <clipPath [id]="id"><path d="M12 0V130a21 21 0 0 0 21 21H115a21 21 0 0 0 21-21V0Z" /></clipPath>
      @if (tapado()) {
        <path class="trama" [attr.clip-path]="recorte" d="M-20 168 128 20M8 168 156 20M36 168 184 20M64 168 212 20M92 168 240 20M-48 168 100 20M-76 168 72 20M-104 168 44 20" />
        <path class="pared discontinua" d="M6 22V130a27 27 0 0 0 27 27H115a27 27 0 0 0 27-27V22" />
        <path class="tapa" d="M1 20H147M62 20v-4a6 6 0 0 1 6-6h12a6 6 0 0 1 6 6v4" />
      } @else {
        <g [attr.clip-path]="recorte">
          <path class="agua" [attr.d]="cuerpo()" />
          <path class="honda" [attr.d]="honda()" />
        </g>
        <path class="pared" d="M6 8V130a27 27 0 0 0 27 27H115a27 27 0 0 0 27-27V8" />
        <path class="superficie" [attr.d]="superficie()" />
      }
    </svg>
  `,
  styles: `
    :host { display: block; flex: none; width: 148px; height: 168px; }
    svg { display: block; width: 100%; height: 100%; touch-action: pan-y; -webkit-tap-highlight-color: transparent; }
    path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
    .pared { stroke: var(--borde-control); stroke-width: 1.75; }
    .discontinua { stroke-dasharray: 5 6; }
    .tapa { stroke: var(--suave); stroke-width: 3; }
    .trama { stroke: var(--borde); stroke-width: 2; }
    .agua { fill: var(--agua); }
    .honda { fill: var(--agua-honda); }
    .superficie { stroke: var(--linea); stroke-width: 3; }
  `,
})
export class UiTanque {
  /** De 0 a 1. */
  readonly nivel = input.required<number>();
  readonly tapado = input(false, { transform: booleanAttribute });

  protected readonly caja = `0 0 ${ANCHO} ${ALTO}`;
  protected readonly id = `ui-tanque-${++siguiente}`;
  protected readonly recorte = `url(#${this.id})`;
  private readonly agua = new Agua(0);
  /** Alturas (px) de la superficie, de izquierda a derecha. */
  private readonly alturas = signal<number[]>(this.leer());
  private cuadro = 0;
  private previo = 0;

  protected readonly superficie = computed(() => `${this.linea(0)}H${ANCHO}`);
  protected readonly cuerpo = computed(() => `${this.linea(0)}V${ALTO}H${IZQUIERDA}Z`);
  /** Una segunda curva, más abajo y casi del mismo tono: la hondura, sin más brillo. */
  protected readonly honda = computed(() => `${this.linea(26, 0)}V${ALTO}H${IZQUIERDA}Z`);

  constructor() {
    effect(() => {
      const nivel = this.nivel();
      if (this.tapado()) return;
      untracked(() => {
        this.agua.llenarHasta(nivel, this.quieto());
        this.despertar();
      });
    });
    inject(DestroyRef).onDestroy(() => cancelAnimationFrame(this.cuadro));
  }

  private quieto(): boolean {
    return document.documentElement.classList.contains('vt-sin-movimiento');
  }

  private leer(): number[] {
    return Array.from({ length: PUNTOS + 1 }, (_, i) => {
      const x = i / PUNTOS;
      return BASE - RECORRIDO * (this.agua.nivel + this.agua.en(x)) - onda(x) * Math.min(1, this.agua.nivel * 8);
    });
  }

  private linea(baja: number, fuerza = 1): string {
    const puntos = this.alturas();
    const media = BASE - RECORRIDO * this.agua.nivel;
    return puntos.map((y, i) => `${i ? 'L' : 'M'}${(IZQUIERDA + (i / PUNTOS) * LADO).toFixed(1)} ${(media + (y - media) * fuerza + baja).toFixed(1)}`).join('');
  }

  /** Solo hay cuadros mientras el agua se mueve. */
  private despertar(): void {
    this.alturas.set(this.leer());
    if (this.cuadro || this.agua.quieta) return;
    this.previo = 0;
    const seguir = (t: number) => {
      this.agua.avanzar(this.previo ? Math.min(0.05, (t - this.previo) / 1000) : 1 / 60);
      this.previo = t;
      this.alturas.set(this.leer());
      this.cuadro = this.agua.quieta ? 0 : requestAnimationFrame(seguir);
    };
    this.cuadro = requestAnimationFrame(seguir);
  }

  protected tocar(e: PointerEvent): void {
    if (this.tapado() || this.quieto()) return;
    const { left, width } = (e.currentTarget as SVGElement).getBoundingClientRect();
    const x = ((e.clientX - left) / (width || ANCHO)) * ANCHO;
    this.agua.golpear((x - IZQUIERDA) / LADO, 0.45);
    this.despertar();
  }
}
