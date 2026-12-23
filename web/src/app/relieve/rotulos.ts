import { Component, ElementRef, effect, input, output, untracked, viewChild } from '@angular/core';

export interface EtiquetaRelieve {
  id: string;
  nombre: string;
  detalle: string;
  /** Por dónde empezar: lleva su llamada. */
  guia?: boolean;
  /** El detalle solo se escribe al señalarla. */
  menor?: boolean;
  apagada?: boolean;
}

/** Píxeles que tapan los paneles. */
export interface Margen {
  izquierda: number;
  derecha: number;
  abajo: number;
  arriba?: number;
}

export interface Caja {
  x: number;
  y: number;
  ancho: number;
  alto: number;
}

type EnPantalla = { x: number; y: number };
type Medida = [ancho: number, alto: number];

/** Lo que cambia entre el relieve y el mapa plano: dónde cae cada cosa en la pantalla. */
export interface VistaRotulos {
  /** Sitios dentro del cantón, del mejor al peor; null si queda detrás de la cámara. */
  puntosDe(id: string): (EnPantalla | null)[];
  /** ¿Lo que se ve en ese píxel es ese cantón? Una montaña delante puede taparlo. */
  esSuyo(id: string, x: number, y: number): boolean;
  /** Marcas que un rótulo no debe tapar. */
  marcas: Caja[];
  margen: Margen;
}

export interface Pedido {
  id: string;
  guia?: boolean;
  menor?: boolean;
  entero: Medida;
  /** Solo con el nombre. */
  corto: Medida;
}

export interface Sitio {
  clave: string;
  caja: Caja;
  corta: boolean;
  /** Punto que señala la llamada. */
  hacia?: EnPantalla;
}

const chocan = (a: Caja, b: Caja, aire = 0) => a.x < b.x + b.ancho + aire && b.x < a.x + a.ancho + aire && a.y < b.y + b.alto + aire && b.y < a.y + a.alto + aire;

/**
 * Reparte los rótulos por orden de importancia: cada nombre, centrado dentro de su cantón, sin pisar a
 * otro ni salirse del hueco. Si no cabe entero va solo el nombre, y si tampoco, no se pone.
 */
export function repartir(pedidos: Pedido[], vista: VistaRotulos, [w, h]: Medida, previos: ReadonlyMap<string, string>): Map<string, Sitio> {
  const { margen: m, marcas } = vista;
  const puestas: Caja[] = [];
  const cabe = (c: Caja) => c.x > m.izquierda && c.x + c.ancho < w - m.derecha && c.y > (m.arriba ?? 0) && c.y + c.alto < h - m.abajo && !puestas.some((o) => chocan(c, o, 2));
  const libre = (c: Caja) => cabe(c) && !marcas.some((o) => chocan(c, o));
  const sitios = new Map<string, Sitio>();
  for (const t of pedidos) {
    const puntos = vista.puntosDe(t.id);
    // Si el que tenía sigue libre, no salta a otro
    const primero = (lista: Sitio[], vale: (c: Caja) => boolean) => [...lista.filter((s) => s.clave === previos.get(t.id)), ...lista].find((s) => vale(s.caja));
    let sitio: Sitio | undefined;
    if (t.guia) {
      // La llamada va al lado, para no tapar el cantón, y una línea la une con él
      const p = puntos.find((x) => x && vista.esSuyo(t.id, x.x, x.y));
      const [ancho, alto] = t.entero;
      const lados = p
        ? [[-ancho - 56, -alto - 26], [56, -alto - 26], [-ancho - 70, -alto / 2], [70, -alto / 2], [-ancho - 56, 34], [56, 34], [-ancho / 2, -alto - 60], [-ancho / 2, 50]]
            .map(([dx, dy], n) => ({ clave: 'g' + n, corta: false, hacia: p, caja: { x: p.x + dx, y: p.y + dy, ancho, alto } }))
        : [];
      sitio = primero(lados, libre) ?? primero(lados, cabe);
    } else {
      const centrar = ([ancho, alto]: Medida, corta: boolean): Sitio[] =>
        puntos.flatMap((p, n) => (p ? [{ clave: (corta ? 'c' : 'e') + n, corta, caja: { x: p.x - ancho / 2, y: p.y - alto / 2, ancho, alto } }] : []));
      const suyo = (c: Caja) => vista.esSuyo(t.id, c.x + c.ancho / 2, c.y + c.alto / 2);
      const cortos = centrar(t.corto, true);
      sitio = (t.menor ? undefined : primero(centrar(t.entero, false), (c) => libre(c) && suyo(c)))
        ?? primero(cortos, (c) => libre(c) && suyo(c))
        ?? primero(cortos, (c) => cabe(c) && suyo(c));
    }
    if (!sitio) continue;
    sitios.set(t.id, sitio);
    puestas.push(sitio.caja);
    if (sitio.hacia) {
      // Tampoco se escribe encima de la línea de la llamada
      const [a, b] = linea(sitio);
      const pasos = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
      for (let i = 1; i <= pasos; i++) puestas.push({ x: a.x + ((b.x - a.x) * i) / pasos - 3, y: a.y + ((b.y - a.y) * i) / pasos - 3, ancho: 6, alto: 6 });
    }
  }
  return sitios;
}

/** De la llamada al punto que señala. */
function linea({ caja: c, hacia }: Sitio): [EnPantalla, EnPantalla] {
  const p = hacia!;
  return [{ x: Math.min(c.x + c.ancho - 8, Math.max(c.x + 8, p.x)), y: Math.min(c.y + c.alto - 4, Math.max(c.y + 4, p.y)) }, p];
}

/** Los nombres de los cantones, iguales sobre el relieve y sobre el mapa plano. */
@Component({
  selector: 'app-rotulos-cantones',
  template: `
    <i #tallo class="tallo" aria-hidden="true"></i>
    <div #capa class="capa">
      @for (e of etiquetas(); track e.id) {
        <button type="button" class="etiqueta" [class.guia]="e.guia" [class.menor]="e.menor" [class.apagada]="e.apagada" [attr.data-id]="e.id" [attr.aria-label]="(e.guia ? 'Empieza aquí. ' : '') + e.nombre + (e.detalle ? ': ' + e.detalle : '')" (click)="elegir.emit(e.id)" (pointerenter)="senalar.emit(e.id)" (pointerleave)="senalar.emit(null)" (focus)="senalar.emit(e.id)" (blur)="senalar.emit(null)">
          @if (e.guia) {
            <em>Empieza aquí</em>
          }
          <strong>{{ e.nombre }}</strong>
          @if (e.detalle) {
            <span>{{ e.detalle }}</span>
          }
        </button>
      }
    </div>
  `,
  styles: `
    :host { position: absolute; inset: 0; display: block; overflow: hidden; pointer-events: none; }
    /* Une «Empieza aquí» con su cantón, esté donde esté la cámara */
    .tallo { position: absolute; left: 0; top: 0; height: 2px; background: var(--boton); transform-origin: 0 50%; opacity: 0; transition: opacity 160ms ease; }
    .tallo::after { content: ''; position: absolute; right: -4px; top: -3px; width: 8px; height: 8px; border-radius: 50%; background: inherit; }
    .capa { position: absolute; inset: 0; }
    .etiqueta { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; min-height: 0; padding: var(--espacio-1) var(--espacio-3); border: 0; border-radius: var(--radio-s); background: var(--placa); color: var(--texto); font-size: var(--letra-etiqueta); font-weight: 600; line-height: 1.25; white-space: nowrap; pointer-events: auto; will-change: transform; transition: opacity 160ms ease, background-color var(--transicion); }
    .etiqueta strong { font-family: var(--fuente-titulo); font-size: var(--letra-texto); font-weight: 600; color: var(--titulo); }
    .etiqueta.menor { padding: 0 var(--espacio-2); }
    .etiqueta.menor strong { font-size: var(--letra-etiqueta); }
    .etiqueta.corta { padding: 0 var(--espacio-2); }
    .etiqueta:is(.menor, .corta) span { display: none; }
    .etiqueta:is(.menor, .corta):is(:hover, :focus-visible) span { display: block; }
    .etiqueta.guia { padding: 0 0 var(--espacio-1); overflow: hidden; background: var(--superficie); box-shadow: var(--sombra-alta); }
    .etiqueta.guia > :not(em) { padding: 0 var(--espacio-3); }
    em { align-self: stretch; margin-bottom: var(--espacio-1); padding: var(--espacio-1) var(--espacio-3); background: var(--boton); color: var(--sobre-acento); font-style: normal; }
    .etiqueta:hover, .etiqueta:focus-visible { z-index: 1; background: var(--superficie); box-shadow: var(--sombra-alta); }
    .etiqueta.apagada { opacity: 0.35; }
    .etiqueta.tapada { opacity: 0; pointer-events: none; }
    .etiqueta.tapada:focus-visible { opacity: 1; }
    @media (max-width: 800px) { .etiqueta span { display: none; } }
  `,
})
export class RotulosCantones {
  /** De la que más importa a la que menos: si dos chocan, se queda la primera. */
  readonly etiquetas = input<EtiquetaRelieve[]>([]);
  /** Cantón elegido, por su id. */
  readonly elegir = output<string>();
  readonly senalar = output<string | null>();
  /** Cambiaron los rótulos: quien los usa vuelve a colocarlos. */
  readonly cambio = output<void>();

  private readonly capa = viewChild.required<ElementRef<HTMLElement>>('capa');
  private readonly tallo = viewChild.required<ElementRef<HTMLElement>>('tallo');
  private medidas = new WeakMap<Element, { entero: Medida; corto: Medida }>();
  private previos = new Map<string, string>();

  constructor() {
    effect((alLimpiar) => {
      this.etiquetas();
      this.olvidar();
      const cuadro = requestAnimationFrame(() => this.cambio.emit());
      alLimpiar(() => cancelAnimationFrame(cuadro));
    });
  }

  /** El tamaño de letra cambió: hay que volver a medir. */
  olvidar(): void {
    this.medidas = new WeakMap();
  }

  colocar(vista: VistaRotulos): void {
    const capa = this.capa().nativeElement;
    const botones = [...capa.children] as HTMLElement[];
    const lista = untracked(this.etiquetas);
    if (botones.length !== lista.length) return;
    // Primero se mide todo y después se escribe: así el navegador calcula una sola vez
    const nuevos = botones.filter((b) => !this.medidas.has(b));
    const medir = () => nuevos.map((b): Medida => [b.offsetWidth, b.offsetHeight]);
    if (nuevos.length) {
      nuevos.forEach((b) => b.classList.remove('corta'));
      const enteros = medir();
      nuevos.forEach((b) => b.classList.toggle('corta', !b.classList.contains('guia')));
      const cortos = medir();
      nuevos.forEach((b, i) => this.medidas.set(b, { entero: enteros[i], corto: cortos[i] }));
    }
    const pedidos = lista.map((t, i) => ({ id: t.id, guia: t.guia, menor: t.menor, ...this.medidas.get(botones[i])! }));
    const sitios = repartir(pedidos, vista, [capa.clientWidth, capa.clientHeight], this.previos);
    lista.forEach((t, i) => {
      const [b, sitio] = [botones[i], sitios.get(t.id)];
      b.classList.toggle('tapada', !sitio);
      if (!sitio) return;
      b.classList.toggle('corta', sitio.corta);
      b.style.transform = `translate(${sitio.caja.x.toFixed(1)}px, ${sitio.caja.y.toFixed(1)}px)`;
    });
    this.previos = new Map([...sitios].map(([id, s]) => [id, s.clave]));
    this.unir([...sitios.values()].find((s) => s.hacia));
  }

  /** Línea de la llamada al punto que señala; sin llamada, ninguna. */
  private unir(s?: Sitio): void {
    const trazo = this.tallo().nativeElement;
    trazo.style.opacity = s ? '1' : '0';
    if (!s) return;
    const [{ x, y }, p] = linea(s);
    trazo.style.width = `${Math.hypot(p.x - x, p.y - y).toFixed(1)}px`;
    trazo.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${Math.atan2(p.y - y, p.x - x).toFixed(4)}rad)`;
  }
}
