import { Component, DestroyRef, ElementRef, InjectionToken, afterNextRender, computed, effect, inject, input, output, signal, untracked, viewChild } from '@angular/core';
import { Graficos } from '../core/graficos';
import { conMovimiento } from '../core/movimiento';
import { Tema } from '../core/tema';
import { porSoftware } from './calidad';
import { cargarAlturas, cargarTerritorio } from './datos-relieve';
import type { Columna, Escena, TinteCanton, ZonaParroquia } from './escena';
import { EnPantalla, EtiquetaRelieve, Margen, RotulosCantones } from './rotulos';

/** Aquí, y solo aquí, se descarga three. Las pruebas ponen otra cosa. */
export const CARGAR_ESCENA = new InjectionToken('cargar la escena 3D', { providedIn: 'root', factory: () => () => import('./escena') });

export type { EtiquetaRelieve, Margen };

export interface Lectura {
  canton: string | null;
  /** Código, si el cantón se ve por parroquias. */
  parroquia: string | null;
  metros: number;
}

/** Qué se encuadra al abrir: un cantón o, sin él, toda la provincia. */
export interface Destino {
  canton: string | null;
}
const LEJOS: Destino = { canton: null };

export type EstadoRelieve = 'cargando' | 'listo' | 'sin-3d';

/** jsdom y los equipos sin tarjeta gráfica no llegan a descargar la escena. */
let yaAdmitido = false;
let sinTarjeta = false;
export function admite3D(): boolean {
  if (yaAdmitido) return true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    const info = gl?.getExtension?.('WEBGL_debug_renderer_info');
    sinTarjeta = !!info && porSoftware(String(gl!.getParameter(info.UNMASKED_RENDERER_WEBGL)));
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
  imports: [RotulosCantones],
  host: { '[class]': "'modo-' + modo()", '[class.listo]': "estado() === 'listo'" },
  template: `
    @if (estado() === 'sin-3d') {
      <ng-content />
    } @else {
      <canvas #lienzo aria-hidden="true" (pointermove)="mover($event)" (pointerleave)="salir()" (pointerdown)="bajar($event)" (pointerup)="soltar($event)"></canvas>
      <app-rotulos-cantones [etiquetas]="etiquetas()" (elegir)="tocarRotulo($event)" (senalar)="senalar($event)" (cambio)="colocarEtiquetas()" />
    }
  `,
  styles: `
    :host { position: absolute; inset: 0; display: block; overflow: hidden; background: var(--rel-cielo); }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; opacity: 0; transition: opacity 700ms ease; touch-action: none; }
    :host(.listo) canvas { opacity: 1; }
    :host(.modo-portada) canvas { touch-action: auto; }
    app-rotulos-cantones { opacity: 0; transition: opacity 500ms ease 500ms; }
    :host(.listo) app-rotulos-cantones { opacity: 1; }
  `,
})
export class Relieve {
  readonly modo = input.required<'portada' | 'mapa'>();
  readonly tintes = input<TinteCanton[]>([]);
  readonly columnas = input<Columna[]>([]);
  /** De la que más importa a la que menos: si dos chocan, se queda la primera. */
  readonly etiquetas = input<EtiquetaRelieve[]>([]);
  readonly margen = input<Margen>({ izquierda: 0, derecha: 0, abajo: 0 });
  private readonly hueco = computed(this.margen, { equal: (a, b) => a.izquierda === b.izquierda && a.derecha === b.derecha && a.abajo === b.abajo && a.arriba === b.arriba });
  /** Las parroquias en que se divide el cantón elegido; vacía, no se divide. */
  readonly parroquias = input<ZonaParroquia[]>([]);
  /** La parroquia elegida; si es una cabecera, también sus urbanas. */
  readonly resaltadas = input<string[]>([]);
  readonly destino = input<Destino>(LEJOS);
  /** Ovitrampa resaltada. */
  readonly senalada = input<string | null>(null);
  /** Cantón elegido, por su id. */
  readonly elegir = output<string>();
  /** Parroquia tocada, por su código. */
  readonly elegirParroquia = output<string>();
  /** Qué hay bajo el cursor. */
  readonly lectura = output<Lectura | null>();

  protected readonly estado = signal<EstadoRelieve>('cargando');
  readonly situacion = this.estado.asReadonly();
  readonly listo = computed(() => this.estado() === 'listo');
  private readonly escena = signal<Escena | null>(null);
  private readonly lienzo = viewChild<ElementRef<HTMLCanvasElement>>('lienzo');
  private readonly rotulos = viewChild(RotulosCantones);
  private readonly cargarEscena = inject(CARGAR_ESCENA);
  private readonly graficos = inject(Graficos);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly tema = inject(Tema);
  private apoyo: { x: number; y: number } | null = null;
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
    effect(() => this.escena()?.parroquias(this.parroquias()));
    effect(() => {
      const [e, , ids] = [this.escena(), this.parroquias(), this.resaltadas()];
      e?.resaltar(ids);
    });
    effect(() => {
      const [e, margen] = [this.escena(), this.hueco()];
      // Con otro hueco puede venir otro tamaño de letra: el del modo sala
      untracked(this.rotulos)?.olvidar();
      e?.medir(this.raiz.clientWidth, this.raiz.clientHeight, margen);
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
      const [{ Escena }, territorio, alturas] = await Promise.all([this.cargarEscena(), cargarTerritorio(), cargarAlturas()]);
      if (this.destruido) return;
      const e = await Escena.crear(lienzo, territorio, alturas, { modo: this.modo(), animar: conMovimiento(), porSoftware: sinTarjeta, alta: this.graficos.modo() === 'alta', alAgotarse: () => this.graficos.avisar(), alDibujar: () => this.colocarEtiquetas() });
      if (this.destruido) return e.destruir();
      lienzo.addEventListener('webglcontextlost', () => this.destruido || this.estado.set('sin-3d'));
      e.medir(this.raiz.clientWidth, this.raiz.clientHeight, this.margen());
      const observador = new ResizeObserver(() => e.medir(this.raiz.clientWidth, this.raiz.clientHeight, this.margen()));
      observador.observe(this.raiz);
      this.escena.set(e);
      this.estado.set('listo');
      const { canton } = untracked(this.destino);
      // Si ya hay un cantón elegido se llega directo a él
      if (canton) await e.irACanton(canton, 0);
      else await e.amanecer();
    } catch {
      if (!this.destruido) this.estado.set('sin-3d');
    }
  }

  irACanton(id: string): Promise<void> {
    return this.escena()?.irACanton(id) ?? Promise.resolve();
  }

  irAParroquia(codigo: string): Promise<void> {
    return this.escena()?.irAParroquia(codigo) ?? Promise.resolve();
  }

  irAProvincia(): Promise<void> {
    return this.escena()?.irAProvincia() ?? Promise.resolve();
  }

  avanzar(): Promise<void> {
    return this.escena()?.avanzar() ?? Promise.resolve();
  }

  protected senalar(id: string | null): void {
    if (this.parroquias().length) this.escena()?.encimaDeParroquia(id);
    else this.escena()?.encima(id);
  }

  protected tocarRotulo(id: string): void {
    if (this.parroquias().length) this.elegirParroquia.emit(id);
    else this.elegir.emit(id);
  }

  protected colocarEtiquetas(): void {
    const e = untracked(this.escena);
    if (!e) return;
    const m = untracked(this.margen);
    const [w, h] = [this.raiz.clientWidth, this.raiz.clientHeight];
    const enHueco = (p: EnPantalla) => p.x > m.izquierda + 30 && p.x < w - m.derecha - 30 && p.y > (m.arriba ?? 0) + 12 && p.y < h - m.abajo - 12;
    // De cerca, una parroquia puede verse solo en parte: su nombre va en lo que se ve
    let vistas: Map<string, EnPantalla[]> | undefined;
    const trozo = (id: string) => {
      if (!vistas) {
        vistas = new Map();
        const [columnas, filas] = [14, 9];
        for (let i = 0; i < columnas * filas; i++) {
          const p = { x: m.izquierda + 32 + ((i % columnas) / (columnas - 1)) * (w - m.izquierda - m.derecha - 64), y: (m.arriba ?? 0) + 14 + (Math.floor(i / columnas) / (filas - 1)) * (h - (m.arriba ?? 0) - m.abajo - 28) };
          const suya = e.bajo(p.x, p.y)?.parroquia;
          if (suya) vistas.set(suya, [...(vistas.get(suya) ?? []), p]);
        }
      }
      return vistas.get(id) ?? [];
    };
    const divididas = untracked(this.parroquias).length > 0;
    untracked(this.rotulos)?.colocar({
      puntosDe: (id) => {
        const puntos = e.sitiosDe(id).map((lugar) => e.proyectar(lugar));
        return !divididas || puntos.filter((p) => p && enHueco(p)).length > 2 ? puntos : [...puntos, ...trozo(id)];
      },
      esSuyo: (id, x, y) => {
        const p = e.bajo(x, y);
        return p?.parroquia === id || p?.canton?.id === id;
      },
      dentro: divididas ? (id, c) => [0, 1].every((k) => [0, 1].every((l) => e.bajo(c.x + k * c.ancho, c.y + l * c.alto)?.parroquia === id)) : undefined,
      marcas: e.cajasDeColumnas(),
      margen: m,
    });
  }

  protected mover(ev: PointerEvent): void {
    const e = this.escena();
    if (!e) return;
    const { width, height } = this.raiz.getBoundingClientRect();
    if (this.modo() === 'portada') this.inclinar((ev.offsetX / width) * 2 - 1, (ev.offsetY / height) * 2 - 1);
    if (ev.buttons) return;
    const p = e.bajo(ev.offsetX, ev.offsetY);
    // Dentro del cantón dividido se señala la parroquia
    e.encimaDeParroquia(p?.parroquia ?? null);
    e.encima(p?.parroquia ? null : (p?.canton?.id ?? null));
    (ev.target as HTMLElement).style.cursor = p?.canton && this.modo() === 'mapa' ? 'pointer' : '';
    this.lectura.emit(p && { canton: p.canton?.nombre ?? null, parroquia: p.parroquia, metros: p.metros });
  }

  /** También la usa la entrada cuando el cursor va sobre el formulario. */
  inclinar(x: number, y: number): void {
    this.escena()?.inclinar(x, y);
  }

  protected salir(): void {
    this.escena()?.encima(null);
    this.escena()?.encimaDeParroquia(null);
    this.lectura.emit(null);
  }

  protected bajar(ev: PointerEvent): void {
    this.apoyo = { x: ev.offsetX, y: ev.offsetY };
  }

  protected soltar(ev: PointerEvent): void {
    const a = this.apoyo;
    this.apoyo = null;
    if (!a || this.modo() !== 'mapa' || Math.hypot(ev.offsetX - a.x, ev.offsetY - a.y) > 6) return;
    const p = this.escena()?.bajo(ev.offsetX, ev.offsetY);
    if (p?.parroquia) this.elegirParroquia.emit(p.parroquia);
    else if (p?.canton) this.elegir.emit(p.canton.id);
  }
}
