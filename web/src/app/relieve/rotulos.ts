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
  /** Si no cabe dentro va al lado, con una línea: ningún nombre se queda sin poner. */
  llamada?: boolean;
  elegida?: boolean;
  /** Nivel de la leyenda (partes.ts), en un punto junto al nombre. */
  nivel?: string;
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

export type EnPantalla = { x: number; y: number };
type Medida = [ancho: number, alto: number];

/** Lo que cambia entre el relieve y el mapa plano: dónde cae cada cosa en la pantalla. */
export interface VistaRotulos {
  /** Sitios dentro del cantón, del mejor al peor; null si queda detrás de la cámara. */
  puntosDe(id: string): (EnPantalla | null)[];
  /** ¿Lo que se ve en ese píxel es ese cantón? Una montaña delante puede taparlo. */
  esSuyo(id: string, x: number, y: number): boolean;
  /** ¿Cabe entero dentro de su zona? Se prefiere a uno que solo tiene dentro el centro. */
  dentro?(id: string, caja: Caja): boolean;
  /** Marcas que un rótulo no debe tapar. */
  marcas: Caja[];
  margen: Margen;
}

export interface Pedido {
  id: string;
  guia?: boolean;
  menor?: boolean;
  llamada?: boolean;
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

const VUELTA = Array.from({ length: 16 }, (_, i) => (i * Math.PI) / 8);
/** Alrededor de un punto, de cerca a lejos. */
const ALREDEDOR = [34, 54, 80, 112, 150, 196, 250].flatMap((r) => VUELTA.map((a) => [Math.cos(a) * r, Math.sin(a) * r] as const));

type Tramo = [EnPantalla, EnPantalla];
const lado = (a: EnPantalla, b: EnPantalla, c: EnPantalla) => Math.sign((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
const seCruzan = ([a, b]: Tramo, [c, d]: Tramo) => lado(a, b, c) !== lado(a, b, d) && lado(c, d, a) !== lado(c, d, b);
/** Cajitas a lo largo de una línea: nada se escribe encima de ella. */
function cajasDeLinea([a, b]: Tramo): Caja[] {
  const pasos = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 8);
  return Array.from({ length: pasos }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / pasos - 3, y: a.y + ((b.y - a.y) * (i + 1)) / pasos - 3, ancho: 6, alto: 6 }));
}

/**
 * Reparte los rótulos por orden de importancia: cada nombre, centrado dentro de su cantón, sin pisar a
 * otro ni salirse del hueco. Si no cabe entero va solo el nombre, y si tampoco, no se pone.
 */
export function repartir(pedidos: Pedido[], vista: VistaRotulos, [w, h]: Medida, previos: ReadonlyMap<string, string>): Map<string, Sitio> {
  const { margen: m, marcas } = vista;
  const puestas: Caja[] = [];
  const lineas: Tramo[] = [];
  const cabe = (c: Caja) => c.x > m.izquierda && c.x + c.ancho < w - m.derecha && c.y > (m.arriba ?? 0) && c.y + c.alto < h - m.abajo && !puestas.some((o) => chocan(c, o, 2));
  const libre = (c: Caja) => cabe(c) && !marcas.some((o) => chocan(c, o));
  const sitios = new Map<string, Sitio>();
  const poner = (id: string, sitio: Sitio) => {
    sitios.set(id, sitio);
    puestas.push(sitio.caja);
    if (!sitio.hacia) return;
    const tramo = linea(sitio);
    lineas.push(tramo);
    puestas.push(...cajasDeLinea(tramo));
  };
  const fuera: Pedido[] = [];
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
      const [enteros, cortos] = [t.menor ? [] : centrar(t.entero, false), centrar(t.corto, true)];
      const metido = (c: Caja) => libre(c) && vista.dentro!(t.id, c);
      sitio = (vista.dentro && (primero(enteros, metido) ?? primero(cortos, metido)))
        ?? primero(enteros, (c) => libre(c) && suyo(c))
        ?? primero(cortos, (c) => libre(c) && suyo(c))
        // Antes que tapar una ovitrampa, mejor al lado
        ?? (t.llamada ? undefined : primero(cortos, (c) => cabe(c) && suyo(c)));
      if (!sitio && t.llamada) fuera.push(t);
    }
    if (sitio) poner(t.id, sitio);
  }
  // Los que no caben dentro, al final: así rodean a los que ya tienen sitio
  for (const t of fuera) {
    const anclas = vista.puntosDe(t.id).filter((x): x is EnPantalla => !!x && x.x > m.izquierda && x.x < w - m.derecha && x.y > (m.arriba ?? 0) && x.y < h - m.abajo && vista.esSuyo(t.id, x.x, x.y)).slice(0, 5);
    const [ancho, alto] = t.corto;
    const lados = anclas.flatMap((p, k) => ALREDEDOR.map(([dx, dy], n): Sitio => ({ clave: `l${k}-${n}`, corta: true, hacia: p, caja: { x: p.x + dx - (dx < -1 ? ancho : dx > 1 ? 0 : ancho / 2), y: p.y + dy - alto / 2, ancho, alto } })));
    const cruza = (s: Sitio) => lineas.some((o) => seCruzan(o, linea(s)));
    const limpio = (s: Sitio) => !cruza(s) && !cajasDeLinea(linea(s)).some((c) => puestas.some((o) => chocan(c, o)));
    const mismos = lados.filter((s) => s.clave === previos.get(t.id));
    // Mejor una línea que pasa junto a otro nombre que un nombre encima de una ovitrampa
    const sitio = [...mismos, ...lados].find((s) => libre(s.caja) && limpio(s)) ?? lados.find((s) => libre(s.caja) && !cruza(s)) ?? lados.find((s) => libre(s.caja)) ?? lados.find((s) => cabe(s.caja));
    if (sitio) poner(t.id, sitio);
  }
  return sitios;
}

/** De la llamada al punto que señala. */
function linea({ caja: c, hacia }: Sitio): Tramo {
  const p = hacia!;
  return [{ x: Math.min(c.x + c.ancho - 8, Math.max(c.x + 8, p.x)), y: Math.min(c.y + c.alto - 4, Math.max(c.y + 4, p.y)) }, p];
}

/** Los nombres de los cantones, iguales sobre el relieve y sobre el mapa plano. */
@Component({
  selector: 'app-rotulos-cantones',
  template: `
    <svg class="tallos" aria-hidden="true"><path #tallos /><path #tallo class="guia" /></svg>
    <div #capa class="capa">
      @for (e of etiquetas(); track e.id) {
        <button type="button" class="etiqueta" [class.guia]="e.guia" [class.menor]="e.menor" [class.apagada]="e.apagada" [class.elegida]="e.elegida" [attr.aria-pressed]="e.elegida ?? null" [attr.data-id]="e.id" [attr.aria-label]="(e.guia ? 'Empieza aquí. ' : '') + e.nombre + (e.detalle ? ': ' + e.detalle : '')" (click)="elegir.emit(e.id)" (pointerenter)="senalar.emit(e.id)" (pointerleave)="senalar.emit(null)" (focus)="senalar.emit(e.id)" (blur)="senalar.emit(null)">
          @if (e.guia) {
            <em>Empieza aquí</em>
          }
          <strong>@if (e.nivel) {<i class="nivel" [style.background]="'var(--' + (e.nivel === 'sin' ? 'trama' : 'tono-' + e.nivel) + ')'"></i>}{{ e.nombre }}</strong>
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
    .tallos { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: var(--titulo); stroke-width: 1.5; stroke-linecap: round; }
    .tallos .guia { stroke: var(--acento-texto); stroke-width: 2; }
    .nivel { display: inline-block; width: 10px; height: 10px; margin-right: var(--espacio-1); border: 1px solid var(--titulo); border-radius: 50%; }
    .capa { position: absolute; inset: 0; }
    .etiqueta { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; min-height: 0; padding: var(--espacio-1) var(--espacio-3); border: 0; border-radius: var(--radio-s); background: var(--placa); color: var(--texto); font-size: var(--letra-detalle); font-weight: 600; line-height: 1.25; white-space: nowrap; pointer-events: auto; will-change: transform; transition: opacity 160ms ease, background-color var(--transicion); }
    .etiqueta strong { font-family: var(--fuente-titulo); font-size: var(--letra-cuerpo); font-weight: 600; color: var(--titulo); }
    .etiqueta.menor { padding: 0 var(--espacio-2); }
    .etiqueta.menor strong { font-size: var(--letra-detalle); }
    .etiqueta.corta { padding: 0 var(--espacio-2); }
    /* Sobre el mapa, solo nombres: la cifra sale al señalar uno o al elegirlo */
    .etiqueta span { display: none; }
    .etiqueta:is(:hover, :focus-visible, .elegida:not(.corta)) span { display: block; }
    .etiqueta.guia { padding: 0 0 var(--espacio-1); overflow: hidden; background: var(--superficie); box-shadow: var(--sombra-alta); }
    .etiqueta.guia > :not(em) { padding: 0 var(--espacio-3); }
    em { align-self: stretch; margin-bottom: var(--espacio-1); padding: var(--espacio-1) var(--espacio-3); background: var(--boton); color: var(--sobre-acento); font-style: normal; }
    .etiqueta:hover, .etiqueta:focus-visible { z-index: 1; background: var(--superficie); box-shadow: var(--sombra-alta); }
    .etiqueta.elegida { z-index: 1; background: var(--boton); }
    .etiqueta.elegida :is(strong, span) { color: var(--sobre-acento); }
    .etiqueta.apagada { opacity: 0.35; }
    .etiqueta.tapada { opacity: 0; pointer-events: none; }
    .etiqueta.tapada:focus-visible { opacity: 1; }
    @media (max-width: 50em) { .etiqueta span { display: none; } }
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
  private readonly tallo = viewChild.required<ElementRef<SVGPathElement>>('tallo');
  private readonly tallos = viewChild.required<ElementRef<SVGPathElement>>('tallos');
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
    const pedidos = lista.map((t, i) => ({ id: t.id, guia: t.guia, menor: t.menor, llamada: t.llamada, elegida: !!t.elegida, ...this.medidas.get(botones[i])! }));
    // La elegida escoge sitio primero, sin moverla en la página: perdería el foco del teclado
    pedidos.sort((a, b) => Number(b.elegida) - Number(a.elegida));
    const sitios = repartir(pedidos, vista, [capa.clientWidth, capa.clientHeight], this.previos);
    lista.forEach((t, i) => {
      const [b, sitio] = [botones[i], sitios.get(t.id)];
      b.classList.toggle('tapada', !sitio);
      if (!sitio) return;
      b.classList.toggle('corta', sitio.corta);
      b.style.transform = `translate(${sitio.caja.x.toFixed(1)}px, ${sitio.caja.y.toFixed(1)}px)`;
    });
    this.previos = new Map([...sitios].map(([id, s]) => [id, s.clave]));
    // Cada línea acaba en un punto sobre su lugar; sin llamadas no hay ninguna
    const trazar = (guia: boolean) =>
      [...sitios].filter(([id, s]) => s.hacia && !!lista.find((t) => t.id === id)?.guia === guia).map(([, s]) => {
        const [a, b] = linea(s);
        const [x, y] = [b.x.toFixed(1), b.y.toFixed(1)];
        return `M${a.x.toFixed(1)} ${a.y.toFixed(1)}L${x} ${y}m-3 0a3 3 0 1 0 6 0a3 3 0 1 0 -6 0`;
      }).join('');
    this.tallo().nativeElement.setAttribute('d', trazar(true));
    this.tallos().nativeElement.setAttribute('d', trazar(false));
  }
}
