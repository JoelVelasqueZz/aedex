import {
  Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, computed, effect, inject, signal, untracked,
  viewChild,
} from '@angular/core';
import L from 'leaflet';
import { CANTONES } from '../../config/cantones';
import { Config } from '../../core/config';
import { Tema } from '../../core/tema';
import { METRICAS, clases, formatear } from './coropleta';
import { csvViviendas, descargar } from './csv';
import { Dibujo, ZOOM_VIVIENDAS } from './dibujo';
import { FichaBarrio } from './ficha-barrio';
import { Etiqueta, Filtros, SIN_FILTROS, etiquetas, parametros, validar } from './filtros';
import { GeolabApi, RADIO_M } from './geolab-api';
import { Umbrales } from './simbologia';
import { CAPAS, Capa, Cercano, Densidad, Elemento, Geobase, Intervencion, RadioDeFoco } from './tipos';

export type Modo = 'explorar' | 'radio' | 'cercanas';
const MODOS: { id: Modo; nombre: string; ayuda: string }[] = [
  { id: 'explorar', nombre: 'Explorar', ayuda: 'Toca un barrio para ver su ficha, o un punto para sus datos.' },
  { id: 'radio', nombre: 'Radio de intervención', ayuda: `Toca un foco, o elígelo de la lista, para ver qué hay a ${RADIO_M} m.` },
  { id: 'cercanas', nombre: 'Ovitrampas cercanas', ayuda: 'Toca un punto del mapa para ver las ovitrampas más cercanas.' },
];
const CAPAS_INICIALES: Record<Capa, boolean> = { barrios: true, focos: true, ovitrampas: true, viviendas: false };

@Component({
  selector: 'app-mapa',
  imports: [FichaBarrio],
  // Sin encapsular: Leaflet crea su propio DOM
  encapsulation: ViewEncapsulation.None,
  templateUrl: './mapa.html',
  styleUrl: './mapa.scss',
})
export class Mapa {
  private readonly api = inject(GeolabApi);
  private readonly config = inject(Config);
  private readonly tema = inject(Tema);
  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');

  protected readonly cantones = CANTONES;
  protected readonly capas = CAPAS;
  protected readonly metricas = METRICAS;
  protected readonly modos = MODOS;
  protected readonly radioM = RADIO_M;
  protected readonly redondear = Math.round;
  protected readonly n = formatear;

  protected readonly canton = signal(CANTONES[0]);
  protected readonly geobase = signal<Geobase | null>(null);
  protected readonly densidad = signal<Densidad[]>([]);
  protected readonly umbrales = signal<Umbrales | null>(null);
  protected readonly sinUmbrales = signal(false);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly filtros = signal<Filtros>(SIN_FILTROS);
  protected readonly errorFiltros = signal('');
  protected readonly visibles = signal(CAPAS_INICIALES);
  protected readonly metrica = signal<(typeof METRICAS)[number]>(METRICAS[0]);
  protected readonly modo = signal<Modo>('explorar');
  protected readonly zoom = signal(14);
  protected readonly panelAbierto = signal(false);
  protected readonly fondoRespaldo = signal(false);
  protected readonly elegido = signal('');
  protected readonly radio = signal<RadioDeFoco | null>(null);
  protected readonly plan = signal<Intervencion | null>(null);
  protected readonly cuantas = signal(5);
  protected readonly cercanas = signal<Cercano[] | null>(null);
  protected readonly avisoHerramienta = signal('');
  protected readonly avisoBusqueda = signal('');

  private readonly dibujo = signal<Dibujo | null>(null);
  private desde: L.LatLng | null = null;
  private pedido = 0;
  private encuadrado = false;

  private readonly nombres = computed(() => new Map(this.densidad().map((d) => [d.barrio_id, d.nombre])));
  protected readonly listaBarrios = computed(() => [...this.densidad()].sort((a, b) => a.nombre.localeCompare(b.nombre)));
  protected readonly focos = computed(() => this.deCapa('focos'));
  protected readonly ovitrampas = computed(() => this.deCapa('ovitrampas'));
  private readonly viviendas = computed(() => this.deCapa('viviendas'));
  protected readonly ficha = computed(() => this.densidad().find((d) => d.barrio_id === this.elegido()) ?? null);
  protected readonly activo = computed(() => this.canton().conDatos);
  protected readonly escala = computed(() => clases(this.densidad().map((d) => d[this.metrica().id]), this.metrica()));
  protected readonly etiquetas = computed(() => etiquetas(this.filtros(), this.nombres()));
  protected readonly nadaCumple = computed(
    () => this.etiquetas().length > 0 && !this.focos().length && !this.ovitrampas().length,
  );
  protected readonly contador = computed(() => {
    const v = this.visibles();
    const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
    const partes = [
      v.focos && cuenta(this.focos().length, 'foco', 'focos'),
      v.ovitrampas && cuenta(this.ovitrampas().length, 'ovitrampa', 'ovitrampas'),
      v.viviendas && cuenta(this.viviendas().length, 'vivienda', 'viviendas'),
    ];
    return partes.filter(Boolean).join(' · ') || 'Sin capas de puntos';
  });
  protected readonly acercarParaViviendas = computed(() => this.visibles().viviendas && this.zoom() < ZOOM_VIVIENDAS);

  constructor() {
    afterNextRender(() => this.crear());
    // Datos y simbología
    effect(() => {
      const d = this.dibujo();
      const g = this.geobase();
      const u = this.umbrales();
      if (!d || !g) return;
      d.datos(g, u);
      if (!this.encuadrado) {
        this.encuadrado = true;
        d.encuadrarBarrios();
      }
    });
    effect(() => {
      const d = this.dibujo();
      const visibles = this.visibles();
      const activo = this.activo();
      this.geobase();
      if (!d) return;
      if (activo) d.mostrar(visibles);
      else d.ocultarTodo();
    });
    effect(() => {
      const d = this.dibujo();
      const densidad = this.densidad();
      const metrica = this.metrica();
      const escala = this.escala();
      this.geobase();
      this.umbrales();
      if (d && densidad.length) d.colorear(densidad, metrica.id, escala, metrica.unidad);
    });
    effect(() => {
      const d = this.dibujo();
      const oscuro = this.tema.oscuro();
      if (!d) return;
      untracked(() => {
        this.fondoRespaldo.set(false);
        d.fondo(oscuro, () => this.fondoRespaldo.set(true));
      });
    });
    inject(DestroyRef).onDestroy(() => this.dibujo()?.destruir());
    void this.cargar();
    void this.cargarUmbrales();
  }

  private deCapa(capa: Capa): Elemento[] {
    return this.geobase()?.features.filter((f) => f.properties.capa === capa) ?? [];
  }

  private crear(): void {
    const canton = this.canton();
    const contenedor = this.lienzo().nativeElement;
    const d = new Dibujo(
      contenedor,
      canton.centro,
      canton.zoom,
      this.config.valor.tiles,
      {
        barrio: (id) => {
          if (this.modo() === 'explorar') this.elegido.set(id);
        },
        punto: (f, p) => this.tocarPunto(f, p),
        mapa: (p) => {
          if (this.modo() === 'cercanas' && this.activo()) void this.buscarCercanas(p);
        },
      },
      (zoom) => this.zoom.set(zoom),
    );
    // El hueco cambia al aparecer avisos o al girar el móvil; Leaflet no se entera solo
    if (typeof ResizeObserver !== 'undefined') {
      const observador = new ResizeObserver(() => d.mapa.invalidateSize());
      observador.observe(contenedor);
      d.mapa.on('unload', () => observador.disconnect());
    }
    this.dibujo.set(d);
  }

  protected async cargar(): Promise<void> {
    const pedido = ++this.pedido;
    const params = parametros(this.filtros());
    this.error.set(false);
    this.cargando.set(true);
    try {
      const [geobase, densidad] = await Promise.all([this.api.geobase(params), this.api.densidad(params)]);
      // Una respuesta vieja no pisa a una más nueva
      if (pedido !== this.pedido) return;
      this.geobase.set(geobase);
      this.densidad.set(densidad);
    } catch {
      if (pedido === this.pedido) this.error.set(true);
    } finally {
      if (pedido === this.pedido) this.cargando.set(false);
    }
  }

  private async cargarUmbrales(): Promise<void> {
    try {
      this.umbrales.set(await this.api.umbrales());
    } catch {
      this.sinUmbrales.set(true);
    }
  }

  protected elegirCanton(valor: string): void {
    this.canton.set(CANTONES.find((c) => c.id === valor) ?? CANTONES[0]);
    this.soltarHerramienta();
    this.elegido.set('');
    this.dibujo()?.encuadrar(this.canton().centro, this.canton().zoom);
    if (this.activo()) this.dibujo()?.encuadrarBarrios();
  }

  private aplicar(filtros: Filtros): void {
    const error = validar(filtros);
    this.errorFiltros.set(error ?? '');
    if (error) return;
    this.filtros.set(filtros);
    this.soltarHerramienta();
    void this.cargar();
  }

  protected filtrar(cambio: Partial<Filtros>): void {
    this.aplicar({ ...this.filtros(), ...cambio });
  }

  protected numeroDe(valor: string): number | null {
    return valor.trim() === '' ? null : Number(valor);
  }

  protected quitar({ claves }: Etiqueta): void {
    const vacios = Object.fromEntries(claves.map((k) => [k, SIN_FILTROS[k]]));
    this.aplicar({ ...this.filtros(), ...vacios });
  }

  protected limpiar(): void {
    this.visibles.set(CAPAS_INICIALES);
    this.aplicar(SIN_FILTROS);
  }

  protected alternar(capa: Capa): void {
    this.visibles.update((v) => ({ ...v, [capa]: !v[capa] }));
  }

  protected elegirMetrica(id: string): void {
    this.metrica.set(METRICAS.find((m) => m.id === id) ?? METRICAS[0]);
  }

  protected buscar(evento: Event, texto: string): void {
    evento.preventDefault();
    this.avisoBusqueda.set('');
    const q = texto.trim().toLowerCase();
    if (!q) return;
    const barrio =
      this.densidad().find((d) => d.nombre.toLowerCase() === q || d.barrio_id === q) ??
      this.densidad().find((d) => d.nombre.toLowerCase().includes(q));
    if (barrio) {
      this.elegido.set(barrio.barrio_id);
      this.dibujo()?.encuadrarBarrios(barrio.barrio_id);
    } else if (!this.dibujo()?.irA(this.ovitrampas().find((o) => o.id.toLowerCase() === q)?.id ?? '')) {
      this.avisoBusqueda.set('No hay ningún barrio ni ovitrampa con ese nombre.');
    }
  }

  protected ajustar(): void {
    this.dibujo()?.encuadrarBarrios(this.elegido());
  }

  private soltarHerramienta(): void {
    this.radio.set(null);
    this.cercanas.set(null);
    this.desde = null;
    this.avisoHerramienta.set('');
    this.dibujo()?.limpiarHerramienta();
  }

  protected async cambiarModo(modo: Modo): Promise<void> {
    this.modo.set(modo);
    this.soltarHerramienta();
    this.elegido.set('');
    if (modo !== 'radio' || this.plan()) return;
    try {
      this.plan.set(await this.api.intervencion());
    } catch {
      this.avisoHerramienta.set('No se pudo cargar el resumen de intervención.');
    }
  }

  private tocarPunto(f: Elemento, p: L.LatLng): void {
    if (this.modo() === 'cercanas') void this.buscarCercanas(p);
    else if (this.modo() === 'radio' && f.properties.capa === 'focos') void this.verRadio(f);
  }

  protected async verRadio(foco: Elemento): Promise<void> {
    this.avisoHerramienta.set('');
    try {
      const radio = await this.api.viviendasDeFoco(foco.id);
      this.radio.set(radio);
      const [lng, lat] = foco.geometry.coordinates;
      this.dibujo()?.radio(L.latLng(lat, lng), radio.radio_m, radio.viviendas);
    } catch {
      this.avisoHerramienta.set(`No se pudo calcular el radio del foco ${foco.id}. Vuelve a intentarlo.`);
    }
  }

  protected exportar(r: RadioDeFoco): void {
    descargar(`SIMULADO-viviendas-${r.foco.id}.csv`, csvViviendas(r.viviendas, this.nombres(), r.foco.id, r.radio_m));
  }

  protected desdeElCentro(): void {
    const d = this.dibujo();
    if (d) void this.buscarCercanas(d.mapa.getCenter());
  }

  protected elegirCuantas(valor: string): void {
    this.cuantas.set(Number(valor));
    if (this.desde) void this.buscarCercanas(this.desde);
  }

  private async buscarCercanas(p: L.LatLng): Promise<void> {
    this.desde = p;
    this.avisoHerramienta.set('');
    try {
      const lista = await this.api.cercanas(p.lng, p.lat, this.cuantas());
      this.cercanas.set(lista);
      this.dibujo()?.cercanas(p, lista);
    } catch {
      this.avisoHerramienta.set('No se pudieron buscar las ovitrampas cercanas. Vuelve a intentarlo.');
    }
  }
}
