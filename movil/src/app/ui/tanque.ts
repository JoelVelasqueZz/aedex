import { Component, DestroyRef, ElementRef, afterNextRender, booleanAttribute, effect, inject, input, untracked, viewChild } from '@angular/core';
import { Agua } from './agua';

/** Dónde está el recipiente dentro del dibujo, en fracciones de su alto: lo usan el dibujo y las etiquetas. */
const BORDE = 0.12;
const BASE = 0.83;
/** Centro del recipiente: deja sitio a la derecha para las etiquetas de nivel. */
const PERSPECTIVA = 0.17;

/** El mismo color, invisible: un degradado hacia blanco transparente dejaría un velo gris. */
const nada = (c: string, alfa = 0): string =>
  c.startsWith('#') ? c.slice(0, 7) + Math.round(alfa * 255).toString(16).padStart(2, '0') : c.replace(/\/\s*[\d.]+\s*\)$/, `/ ${alfa})`);

/** Altura (0 a 1, desde arriba) a la que queda un nivel del tanque. */
export const alturaDeNivel = (nivel: number): number => BASE - (BASE - BORDE) * nivel;

const COLORES = {
  agua: '--agua', luz: '--agua-luz', honda: '--agua-honda', reflejo: '--reflejo', vidrio: '--tanque-vidrio', brillo: '--tanque-brillo', canto: '--tanque-canto',
  sombra: '--tanque-sombra', tapa: '--tanque-tapa', tapaLuz: '--tanque-tapa-luz', tapaHonda: '--tanque-tapa-honda',
  apagado: '--tanque-apagado', apagadoHonda: '--tanque-apagado-honda',
} as const;
type Colores = Record<keyof typeof COLORES, string>;

interface Onda {
  x: number;
  edad: number;
}

/**
 * Un tanque de vidrio con agua que se comporta como agua: sube a su nivel, se mece al tocarla o al inclinar el
 * teléfono y se queda quieta. Solo dibuja mientras algo se mueve. Tapado, está opaco y sin agua a la vista:
 * «sin datos» no es «vacío».
 */
@Component({
  selector: 'ui-tanque',
  template: `<canvas #lienzo aria-hidden="true" (pointerdown)="tocar($event)" (pointermove)="arrastrar($event)"></canvas>`,
  styles: `
    :host { display: block; position: relative; }
    canvas { display: block; width: 100%; height: 100%; touch-action: pan-y; }
  `,
})
export class UiTanque {
  /** De 0 a 1. */
  readonly nivel = input.required<number>();
  readonly tapado = input(false, { transform: booleanAttribute });

  private readonly lienzo = viewChild.required<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly anfitrion = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly agua = new Agua(0);
  private ctx: CanvasRenderingContext2D | null = null;
  private colores!: Colores;
  private ancho = 0;
  private alto = 0;
  private cuadro = 0;
  private previo = 0;
  private ondas: Onda[] = [];
  private ultimoGiro = 0;
  private reposo: number | null = null;
  private listo = false;

  constructor() {
    afterNextRender(() => this.empezar());
    effect(() => {
      const nivel = this.nivel();
      this.tapado();
      untracked(() => {
        this.agua.llenarHasta(nivel, this.quieto());
        this.despertar();
      });
    });
    inject(DestroyRef).onDestroy(() => this.terminar());
  }

  private limpiar: (() => void)[] = [];

  private quieto(): boolean {
    return document.documentElement.classList.contains('vt-sin-movimiento');
  }

  private empezar(): void {
    this.ctx = this.lienzo().nativeElement.getContext?.('2d') ?? null;
    if (!this.ctx) return;
    this.listo = true;
    this.leerColores();
    this.medir();
    if (typeof ResizeObserver !== 'undefined') {
      const r = new ResizeObserver(() => {
        this.medir();
        this.despertar();
      });
      r.observe(this.anfitrion);
      this.limpiar.push(() => r.disconnect());
    }
    // El tema, el contraste y el nivel cambian los colores
    const m = new MutationObserver(() => {
      this.leerColores();
      if (this.quieto()) this.agua.llenarHasta(this.nivel(), true);
      this.despertar();
    });
    m.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    if (this.anfitrion.parentElement) m.observe(this.anfitrion.parentElement, { attributes: true, attributeFilter: ['class'] });
    this.limpiar.push(() => m.disconnect());
    const girar = (e: DeviceOrientationEvent) => this.girar(e.gamma);
    window.addEventListener('deviceorientation', girar);
    this.limpiar.push(() => window.removeEventListener('deviceorientation', girar));
    this.despertar();
  }

  private terminar(): void {
    cancelAnimationFrame(this.cuadro);
    for (const f of this.limpiar) f();
  }

  private leerColores(): void {
    const e = getComputedStyle(this.anfitrion);
    this.colores = Object.fromEntries(Object.entries(COLORES).map(([k, v]) => [k, e.getPropertyValue(v).trim()])) as Colores;
  }

  private medir(): void {
    const c = this.lienzo().nativeElement;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.ancho = c.clientWidth;
    this.alto = c.clientHeight;
    c.width = Math.round(this.ancho * dpr);
    c.height = Math.round(this.alto * dpr);
    this.ctx?.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** Solo hay cuadros mientras el agua se mueve. */
  private despertar(): void {
    if (!this.listo || this.cuadro) return;
    this.previo = 0;
    const seguir = (t: number) => {
      const dt = this.previo ? Math.min(0.05, (t - this.previo) / 1000) : 1 / 60;
      this.previo = t;
      if (!this.tapado()) this.agua.avanzar(dt);
      for (const o of this.ondas) o.edad += dt;
      this.ondas = this.ondas.filter((o) => o.edad < 1.5);
      this.dibujar();
      this.cuadro = this.tapado() || (this.agua.quieta && !this.ondas.length) ? 0 : requestAnimationFrame(seguir);
    };
    this.cuadro = requestAnimationFrame(seguir);
  }

  /** El giro cuenta desde como se sostiene el teléfono; los temblores de la mano no lo mueven. */
  private girar(gamma: number | null): void {
    if (gamma === null || this.tapado() || this.quieto()) return;
    this.reposo ??= gamma;
    this.reposo += (gamma - this.reposo) * 0.01;
    const giro = gamma - this.reposo;
    if (Math.abs(giro - this.ultimoGiro) < 2.5) return;
    this.ultimoGiro = giro;
    this.agua.inclinar(giro);
    this.despertar();
  }

  private lugar(e: PointerEvent): number {
    const { cx, rx } = this.medidas();
    return (e.offsetX - (cx - rx)) / (2 * rx);
  }

  protected tocar(e: PointerEvent): void {
    const x = this.lugar(e);
    if (this.tapado() || this.quieto() || x < -0.05 || x > 1.05) return;
    this.agua.golpear(x);
    this.ondas.push({ x: Math.min(0.9, Math.max(0.1, x)), edad: 0 });
    this.despertar();
  }

  protected arrastrar(e: PointerEvent): void {
    if (!(e.buttons & 1) || this.tapado() || this.quieto()) return;
    this.agua.golpear(this.lugar(e), 0.16);
    this.despertar();
  }

  private medidas() {
    const alto = this.alto * (BASE - BORDE);
    const rx = Math.min(this.ancho * 0.31, alto * 0.62);
    return { cx: this.ancho * 0.36, rx, ry: rx * PERSPECTIVA, arriba: this.alto * BORDE, abajo: this.alto * BASE, alto };
  }

  private dibujar(): void {
    const g = this.ctx;
    if (!g || !this.ancho) return;
    g.clearRect(0, 0, this.ancho, this.alto);
    this.sombra(g);
    if (this.tapado()) this.cubierto(g);
    else {
      this.vidrioDetras(g);
      this.liquido(g);
      this.vidrioDelante(g);
    }
  }

  private sombra(g: CanvasRenderingContext2D): void {
    const { cx, rx, ry, abajo } = this.medidas();
    g.save();
    g.translate(cx + rx * 0.12, abajo + ry * 1.05);
    g.scale(1, 0.2);
    const r = rx * 1.3;
    const d = g.createRadialGradient(0, 0, rx * 0.4, 0, 0, r);
    d.addColorStop(0, this.colores.sombra);
    d.addColorStop(1, nada(this.colores.sombra));
    g.fillStyle = d;
    g.beginPath();
    g.arc(0, 0, r, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /** Contorno del cilindro entre dos alturas, con los bordes curvos de la perspectiva. */
  private cuerpo(g: CanvasRenderingContext2D, arriba: number, abajo: number): void {
    const { cx, rx, ry } = this.medidas();
    g.beginPath();
    g.moveTo(cx - rx, arriba);
    g.lineTo(cx - rx, abajo);
    g.ellipse(cx, abajo, rx, ry, 0, Math.PI, 0, true);
    g.lineTo(cx + rx, arriba);
  }

  private vidrioDetras(g: CanvasRenderingContext2D): void {
    const { cx, rx, ry, arriba, abajo } = this.medidas();
    this.cuerpo(g, arriba, abajo);
    g.ellipse(cx, arriba, rx, ry, 0, 0, Math.PI, true);
    g.closePath();
    const d = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    d.addColorStop(0, this.colores.vidrio);
    d.addColorStop(0.3, nada(this.colores.vidrio));
    d.addColorStop(0.7, nada(this.colores.vidrio));
    d.addColorStop(1, this.colores.vidrio);
    g.fillStyle = d;
    g.fill();
    g.strokeStyle = this.colores.canto;
    g.lineWidth = 1.25;
    g.globalAlpha = 0.55;
    g.beginPath();
    g.ellipse(cx, arriba, rx, ry, 0, Math.PI, 0);
    g.stroke();
    g.beginPath();
    g.ellipse(cx, abajo, rx, ry, 0, Math.PI, 0);
    g.stroke();
    g.globalAlpha = 1;
  }

  private liquido(g: CanvasRenderingContext2D): void {
    const { cx, rx: r, ry: b, abajo, alto } = this.medidas();
    const rx = r - 3;
    const ry = b * 0.96;
    const y0 = abajo - alto * this.agua.nivel;
    const n = 44;
    const frente: [number, number][] = [];
    const fondo: [number, number][] = [];
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (1 - i / n);
      const x = Math.cos(a);
      const h = this.agua.en((x + 1) / 2) * alto;
      frente.push([cx + rx * x, y0 - h + ry * Math.sin(a)]);
      // La orilla de atrás se ve más baja y más tranquila: da la profundidad
      fondo.push([cx + rx * x, y0 - h * 0.72 - ry * Math.sin(a)]);
    }
    const trazar = (p: [number, number][], alReves = false) => {
      for (const [x, y] of alReves ? [...p].reverse() : p) g.lineTo(x, y);
    };

    // Cuerpo del agua: translúcida, clara junto a la superficie y honda abajo
    g.beginPath();
    trazar(frente);
    g.lineTo(cx + rx, abajo - 2);
    g.ellipse(cx, abajo - 2, rx, ry, 0, 0, Math.PI);
    g.closePath();
    const v = g.createLinearGradient(0, y0, 0, abajo + ry);
    v.addColorStop(0, this.colores.luz);
    v.addColorStop(0.16, this.colores.agua);
    v.addColorStop(1, this.colores.honda);
    g.globalAlpha = 0.86;
    g.fillStyle = v;
    g.fill();
    g.save();
    g.clip();
    // Curva del cilindro: el agua se ve más densa hacia los lados
    const lados = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    lados.addColorStop(0, this.colores.honda);
    lados.addColorStop(0.3, nada(this.colores.honda));
    lados.addColorStop(0.66, nada(this.colores.honda));
    lados.addColorStop(1, this.colores.honda);
    g.globalAlpha = 0.62;
    g.fillStyle = lados;
    g.fillRect(cx - rx, y0 - alto * 0.3, rx * 2, alto * 1.5);
    // El fondo se adivina a través del agua, con la luz que llega hasta él
    const luz = g.createRadialGradient(cx - rx * 0.1, abajo / PERSPECTIVA, 0, cx - rx * 0.1, abajo / PERSPECTIVA, rx * 0.86);
    luz.addColorStop(0, this.colores.luz);
    luz.addColorStop(1, nada(this.colores.luz));
    g.save();
    g.scale(1, PERSPECTIVA);
    g.globalAlpha = 0.34;
    g.fillStyle = luz;
    g.fillRect(cx - rx, (abajo - ry) / PERSPECTIVA, rx * 2, (ry * 2) / PERSPECTIVA);
    g.restore();
    g.globalAlpha = 0.28;
    g.strokeStyle = this.colores.luz;
    g.lineWidth = 1;
    g.beginPath();
    g.ellipse(cx, abajo - 2, rx, ry, 0, Math.PI, 0);
    g.stroke();
    // Haces de luz suaves que entran por la superficie y se mueven con las ondas
    for (const [sitio, medio, alfa] of [[0.27, 0.13, 0.3], [0.47, 0.2, 0.36], [0.72, 0.1, 0.22]]) {
      const giro = (this.agua.en(sitio + 0.05) - this.agua.en(sitio - 0.05)) * 2.4;
      const x = cx - rx + sitio * 2 * rx;
      const w = medio * rx;
      g.save();
      g.translate(x, y0);
      g.transform(1, 0, -0.16 + giro, 1, 0, 0);
      // Una elipse muy alargada: se apaga hacia los lados y hacia el fondo, sin cortes
      const largo = (abajo - y0) * 0.94;
      g.scale(w, largo);
      const haz = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      haz.addColorStop(0, this.colores.luz);
      haz.addColorStop(0.45, nada(this.colores.luz, 0.45));
      haz.addColorStop(1, nada(this.colores.luz));
      g.globalAlpha = alfa;
      g.fillStyle = haz;
      g.fillRect(-1, -0.2, 2, 1.2);
      g.restore();
    }
    g.restore();
    g.globalAlpha = 1;

    // Superficie vista desde arriba
    g.beginPath();
    trazar(fondo);
    trazar(frente, true);
    g.closePath();
    const s = g.createLinearGradient(cx - rx, y0 - ry, cx + rx, y0 + ry);
    s.addColorStop(0, this.colores.luz);
    s.addColorStop(0.5, this.colores.agua);
    s.addColorStop(1, this.colores.luz);
    g.fillStyle = s;
    g.fill();
    g.save();
    g.clip();
    // El color del nivel, reflejado en el lado de la luz
    const tinte = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    tinte.addColorStop(0, nada(this.colores.reflejo));
    tinte.addColorStop(1, this.colores.reflejo);
    g.globalAlpha = 0.55;
    g.fillStyle = tinte;
    g.fillRect(cx - rx, y0 - ry * 3, rx * 2, ry * 6);
    // Destellos del cielo sobre el agua
    g.strokeStyle = this.colores.brillo;
    g.lineCap = 'round';
    for (const [u, w, a, o] of [[-0.42, -0.45, 0.34, 0.75], [0.12, -0.62, 0.2, 0.5], [0.34, 0.3, 0.26, 0.55], [-0.2, 0.42, 0.14, 0.4]]) {
      const x = cx + u * rx;
      const y = y0 - this.agua.en((u + 1) / 2) * alto * 0.86 + w * ry;
      g.globalAlpha = o;
      g.lineWidth = 1.6;
      g.beginPath();
      g.ellipse(x, y, a * rx, ry * 0.12, 0, Math.PI * 1.08, Math.PI * 1.92);
      g.stroke();
    }
    g.lineCap = 'butt';
    for (const o of this.ondas) {
      const t = o.edad / 1.5;
      g.strokeStyle = this.colores.brillo;
      g.lineWidth = 2;
      for (const retraso of [0, 0.16]) {
        const k = t - retraso;
        if (k <= 0) continue;
        g.globalAlpha = 0.8 * (1 - t) ** 1.5;
        g.beginPath();
        g.ellipse(cx - rx + o.x * 2 * rx, y0 - this.agua.en(o.x) * alto, k * rx * 1.5, k * ry * 1.5, 0, 0, Math.PI * 2);
        g.stroke();
      }
    }
    g.restore();
    // La línea del agua lleva el color del nivel: es la medida que se lee en la escala
    g.strokeStyle = this.colores.reflejo;
    g.lineWidth = 3;
    g.beginPath();
    trazar(frente);
    g.stroke();
    g.globalAlpha = 1;
  }

  private vidrioDelante(g: CanvasRenderingContext2D): void {
    const { cx, rx, ry, arriba, abajo, alto } = this.medidas();
    g.strokeStyle = this.colores.canto;
    g.lineWidth = 1.5;
    this.cuerpo(g, arriba, abajo);
    g.stroke();
    // Un solo reflejo, tenue, del lado de la luz
    const franja = (desde: number, hasta: number, alfa: number) => {
      const curva = (u: number) => ry * Math.sqrt(1 - u * u);
      const d = g.createLinearGradient(0, arriba, 0, abajo);
      d.addColorStop(0, this.colores.brillo);
      d.addColorStop(1, nada(this.colores.brillo));
      g.globalAlpha = alfa;
      g.fillStyle = d;
      g.beginPath();
      g.moveTo(cx + rx * desde, arriba + curva(desde) + alto * 0.03);
      g.lineTo(cx + rx * hasta, arriba + curva(hasta) + alto * 0.03);
      g.lineTo(cx + rx * hasta, abajo + curva(hasta) - alto * 0.1);
      g.lineTo(cx + rx * desde, abajo + curva(desde) - alto * 0.1);
      g.fill();
    };
    franja(-0.88, -0.74, 0.3);
    g.globalAlpha = 1;
    this.labio(g, this.colores.brillo);
  }

  /** El borde grueso de la boca del recipiente. */
  private labio(g: CanvasRenderingContext2D, luz: string): void {
    const { cx, rx, ry, arriba } = this.medidas();
    g.lineCap = 'round';
    g.strokeStyle = this.colores.canto;
    g.lineWidth = 1.25;
    for (const d of [-2, 2.5]) {
      g.beginPath();
      g.ellipse(cx, arriba, rx + d, ry + d * 0.6, 0, 0, Math.PI * 2);
      g.globalAlpha = 0.7;
      g.stroke();
    }
    g.globalAlpha = 1;
    g.strokeStyle = luz;
    g.lineWidth = 3;
    g.beginPath();
    g.ellipse(cx, arriba, rx, ry, 0, 0.1, Math.PI - 0.1);
    g.stroke();
    g.globalAlpha = 0.5;
    g.lineWidth = 2;
    g.beginPath();
    g.ellipse(cx, arriba, rx, ry, 0, Math.PI + 0.3, Math.PI * 2 - 0.9);
    g.stroke();
    g.globalAlpha = 1;
    g.lineCap = 'butt';
  }

  /** Tapado y apagado: paredes opacas, una lona atada encima y nada que se lea como nivel. */
  private cubierto(g: CanvasRenderingContext2D): void {
    const { cx, rx, ry, arriba, abajo } = this.medidas();
    this.cuerpo(g, arriba, abajo);
    g.closePath();
    const d = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    d.addColorStop(0, this.colores.apagadoHonda);
    d.addColorStop(0.32, this.colores.apagado);
    d.addColorStop(1, this.colores.apagadoHonda);
    g.fillStyle = d;
    g.fill();
    // La trama de «sin datos», la misma idea que en los mapas y gráficos
    g.save();
    g.clip();
    g.strokeStyle = this.colores.tapaLuz;
    g.globalAlpha = 0.42;
    g.lineWidth = 1.5;
    for (let x = cx - rx * 3; x < cx + rx * 2; x += 11) {
      g.beginPath();
      g.moveTo(x, abajo + ry);
      g.lineTo(x + (abajo - arriba), arriba);
      g.stroke();
    }
    g.restore();
    g.globalAlpha = 1;
    const falda = ry * 1.5;
    const t = g.createLinearGradient(cx - rx, 0, cx + rx, 0);
    t.addColorStop(0, this.colores.tapaHonda);
    t.addColorStop(0.35, this.colores.tapa);
    t.addColorStop(1, this.colores.tapaHonda);
    const w = rx * 1.06;
    g.fillStyle = t;
    g.beginPath();
    g.moveTo(cx - w, arriba);
    g.lineTo(cx - w, arriba + falda);
    g.ellipse(cx, arriba + falda, w, ry * 1.06, 0, Math.PI, 0, true);
    g.lineTo(cx + w, arriba);
    g.closePath();
    g.fill();
    const techo = g.createLinearGradient(cx - w, arriba - ry, cx + w, arriba + ry);
    techo.addColorStop(0, this.colores.tapaLuz);
    techo.addColorStop(1, this.colores.tapa);
    g.fillStyle = techo;
    g.beginPath();
    g.ellipse(cx, arriba, w, ry * 1.06, 0, 0, Math.PI * 2);
    g.fill();
    // Asa
    g.strokeStyle = this.colores.tapaHonda;
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.ellipse(cx, arriba - 1, rx * 0.17, ry * 0.95, 0, Math.PI, 0);
    g.stroke();
    g.lineCap = 'butt';
  }
}
