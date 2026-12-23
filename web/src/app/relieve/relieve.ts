import { Component, DestroyRef, ElementRef, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { conMovimiento } from '../core/movimiento';
import { Tema } from '../core/tema';
import { Punto, cargarAlturas, cargarTerritorio } from './datos-relieve';
import type { Columna, Escena, TinteCanton } from './escena';

export interface EtiquetaRelieve {
  id: string;
  lugar: Punto;
  nombre: string;
  detalle: string;
  /** Por dónde empezar: lleva su llamada. */
  guia?: boolean;
  /** El detalle solo se escribe al señalarla. */
  menor?: boolean;
  apagada?: boolean;
}

export interface Margen {
  izquierda: number;
  derecha: number;
  abajo: number;
}

export interface Lectura {
  canton: string | null;
  metros: number;
}

export type EstadoRelieve = 'cargando' | 'listo' | 'sin-3d';

/** jsdom y los equipos sin tarjeta gráfica no llegan a descargar la escena. */
let yaAdmitido = false;
export function admite3D(): boolean {
  if (yaAdmitido) return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    // Preparar la tarjeta gráfica cuesta: se prueba una vez y se suelta
    gl?.getExtension?.('WEBGL_lose_context')?.loseContext();
    return (yaAdmitido = !!gl);
  } catch {
    return false;
  }
}

/** El Oro en 3D. Si el equipo no lo admite, queda lo que se proyecte dentro. */
@Component({
  selector: 'app-relieve',
  host: { '[class]': "'modo-' + modo()", '[class.listo]': "estado() === 'listo'" },
  template: `
    @if (estado() === 'sin-3d') {
      <ng-content />
    } @else {
      <canvas #lienzo aria-hidden="true" (pointermove)="mover($event)" (pointerleave)="salir()" (pointerdown)="bajar($event)" (pointerup)="soltar($event)"></canvas>
      <div #capa class="capa">
        @for (e of etiquetas(); track e.id) {
          <button type="button" class="etiqueta" [class.guia]="e.guia" [class.menor]="e.menor" [class.apagada]="e.apagada" [attr.data-id]="e.id" [attr.aria-label]="(e.guia ? 'Empieza aquí. ' : '') + e.nombre + (e.detalle ? ': ' + e.detalle : '')" (click)="elegir.emit(e.id)" (pointerenter)="senalarCanton(e.id)" (pointerleave)="senalarCanton(null)" (focus)="senalarCanton(e.id)" (blur)="senalarCanton(null)">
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
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; display: block; overflow: hidden; background: var(--rel-cielo); }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; opacity: 0; transition: opacity 700ms ease; touch-action: none; }
    :host(.listo) canvas { opacity: 1; }
    :host(.modo-portada) canvas { touch-action: auto; }
    .capa { position: absolute; inset: 0; overflow: hidden; pointer-events: none; opacity: 0; transition: opacity 500ms ease 500ms; }
    :host(.listo) .capa { opacity: 1; }
    .etiqueta { position: absolute; left: 0; top: 0; display: flex; flex-direction: column; align-items: center; min-height: 0; padding: var(--espacio-1) var(--espacio-3); border: 0; border-radius: var(--radio-s); background: var(--placa); color: var(--texto); font-size: var(--letra-etiqueta); font-weight: 600; line-height: 1.25; white-space: nowrap; pointer-events: auto; will-change: transform; transition: opacity 160ms ease, background-color var(--transicion); }
    .etiqueta strong { font-family: var(--fuente-titulo); font-size: var(--letra-texto); font-weight: 600; color: var(--titulo); }
    .etiqueta.menor { padding: 0 var(--espacio-2); }
    .etiqueta.menor strong { font-size: var(--letra-etiqueta); }
    .etiqueta.menor span { display: none; }
    .etiqueta.menor:is(:hover, :focus-visible) span { display: block; }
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
export class Relieve {
  readonly modo = input.required<'portada' | 'mapa'>();
  readonly tintes = input<TinteCanton[]>([]);
  readonly columnas = input<Columna[]>([]);
  /** De la que más importa a la que menos: si dos chocan, se queda la primera. */
  readonly etiquetas = input<EtiquetaRelieve[]>([]);
  /** Píxeles que tapan los paneles. */
  readonly margen = input<Margen>({ izquierda: 0, derecha: 0, abajo: 0 });
  private readonly hueco = computed(this.margen, { equal: (a, b) => a.izquierda === b.izquierda && a.derecha === b.derecha && a.abajo === b.abajo });
  /** Ovitrampa resaltada. */
  readonly senalada = input<string | null>(null);
  /** Cantón elegido, por su id. */
  readonly elegir = output<string>();
  /** Qué hay bajo el cursor. */
  readonly lectura = output<Lectura | null>();

  protected readonly estado = signal<EstadoRelieve>('cargando');
  readonly situacion = this.estado.asReadonly();
  readonly listo = computed(() => this.estado() === 'listo');
  private readonly escena = signal<Escena | null>(null);
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly capa = viewChild<ElementRef<HTMLElement>>('capa');
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly tema = inject(Tema);
  private apoyo: { x: number; y: number } | null = null;
  private medidas = new WeakMap<Element, { ancho: number; alto: number }>();
  private destruido = false;

  constructor() {
    afterNextRender(() => void this.preparar());
    effect(() => {
      const [e, oscuro] = [this.escena(), this.tema.oscuro()];
      if (!e) return;
      // La clase del tema la pone otro efecto: se lee en el cuadro siguiente
      requestAnimationFrame(() => {
        if (this.destruido) return;
        void oscuro;
        e.colores();
        e.tenir(untracked(this.tintes));
        e.columnas(untracked(this.columnas));
      });
    });
    effect(() => {
      const t = this.tintes();
      untracked(this.escena)?.tenir(t);
    });
    effect(() => {
      const c = this.columnas();
      untracked(this.escena)?.columnas(c);
    });
    effect(() => this.escena()?.senalar(this.senalada()));
    effect(() => {
      const [e, margen] = [this.escena(), this.hueco()];
      e?.medir(this.raiz.clientWidth, this.raiz.clientHeight, margen);
    });
    effect(() => {
      this.etiquetas();
      this.medidas = new WeakMap();
      if (this.escena()) requestAnimationFrame(() => this.colocarEtiquetas());
    });
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      untracked(this.escena)?.destruir();
    });
  }

  private async preparar(): Promise<void> {
    const lienzo = this.lienzo()?.nativeElement;
    if (!lienzo || !admite3D()) return this.estado.set('sin-3d');
    try {
      const [{ Escena }, territorio, alturas] = await Promise.all([import('./escena'), cargarTerritorio(), cargarAlturas()]);
      if (this.destruido) return;
      const e = await Escena.crear(lienzo, territorio, alturas, { modo: this.modo(), animar: conMovimiento(), alDibujar: () => this.colocarEtiquetas() });
      if (this.destruido) return e.destruir();
      lienzo.addEventListener('webglcontextlost', () => this.destruido || this.estado.set('sin-3d'));
      e.medir(this.raiz.clientWidth, this.raiz.clientHeight, this.margen());
      const observador = new ResizeObserver(() => e.medir(this.raiz.clientWidth, this.raiz.clientHeight, this.margen()));
      observador.observe(this.raiz);
      this.escena.set(e);
      this.estado.set('listo');
      await e.amanecer();
    } catch {
      if (!this.destruido) this.estado.set('sin-3d');
    }
  }

  irACanton(id: string): Promise<void> {
    return this.escena()?.irACanton(id) ?? Promise.resolve();
  }

  irAProvincia(): Promise<void> {
    return this.escena()?.irAProvincia() ?? Promise.resolve();
  }

  avanzar(): Promise<void> {
    return this.escena()?.avanzar() ?? Promise.resolve();
  }

  protected senalarCanton(id: string | null): void {
    this.escena()?.encima(id);
  }

  private colocarEtiquetas(): void {
    const [e, capa] = [untracked(this.escena), this.capa()?.nativeElement];
    if (!e || !capa) return;
    const puestas: { x: number; y: number; ancho: number; alto: number }[] = [];
    const botones = [...capa.children] as HTMLElement[];
    const [w, h, m] = [capa.clientWidth, capa.clientHeight, untracked(this.margen)];
    const cabe = (c: { x: number; y: number; ancho: number; alto: number }) => c.x > m.izquierda && c.x + c.ancho < w - m.derecha && c.y > 0 && c.y + c.alto < h - m.abajo;
    // Primero se mide todo y después se escribe: así el navegador calcula una sola vez
    for (const b of botones) if (!this.medidas.has(b)) this.medidas.set(b, { ancho: b.offsetWidth, alto: b.offsetHeight });
    untracked(this.etiquetas).forEach((t, i) => {
      const b = botones[i];
      if (!b) return;
      const p = e.proyectar(t.lugar);
      const { ancho, alto } = this.medidas.get(b)!;
      // Debajo del lugar y, si no cabe, a un lado o encima
      const sitios = p ? [[-ancho / 2, 10], [14, -alto / 2], [-ancho - 14, -alto / 2], [-ancho / 2, -alto - 10]].map(([dx, dy]) => ({ x: p.x + dx, y: p.y + dy, ancho, alto })) : [];
      const libre = sitios.find((c) => cabe(c) && !puestas.some((o) => c.x < o.x + o.ancho && o.x < c.x + c.ancho && c.y < o.y + o.alto - 4 && o.y < c.y + c.alto - 4));
      const [caja, choca] = [libre ?? sitios[0], !libre];
      b.classList.toggle('tapada', choca);
      if (!caja) return;
      b.style.transform = `translate(${caja.x.toFixed(1)}px, ${caja.y.toFixed(1)}px)`;
      if (!choca) puestas.push(caja);
    });
  }

  protected mover(ev: PointerEvent): void {
    const e = this.escena();
    if (!e) return;
    const { width, height } = this.raiz.getBoundingClientRect();
    if (this.modo() === 'portada') this.inclinar((ev.offsetX / width) * 2 - 1, (ev.offsetY / height) * 2 - 1);
    if (ev.buttons) return;
    const p = e.bajo(ev.offsetX, ev.offsetY);
    e.encima(p?.canton?.id ?? null);
    (ev.target as HTMLElement).style.cursor = p?.canton && this.modo() === 'mapa' ? 'pointer' : '';
    this.lectura.emit(p && { canton: p.canton?.nombre ?? null, metros: p.metros });
  }

  /** También la usa la entrada cuando el cursor va sobre el formulario. */
  inclinar(x: number, y: number): void {
    this.escena()?.inclinar(x, y);
  }

  protected salir(): void {
    this.escena()?.encima(null);
    this.lectura.emit(null);
  }

  protected bajar(ev: PointerEvent): void {
    this.apoyo = { x: ev.offsetX, y: ev.offsetY };
  }

  protected soltar(ev: PointerEvent): void {
    const a = this.apoyo;
    this.apoyo = null;
    if (!a || this.modo() !== 'mapa' || Math.hypot(ev.offsetX - a.x, ev.offsetY - a.y) > 6) return;
    const canton = this.escena()?.bajo(ev.offsetX, ev.offsetY)?.canton;
    if (canton) this.elegir.emit(canton.id);
  }
}
