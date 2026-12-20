import {
  Component, DestroyRef, ElementRef, ViewEncapsulation, afterNextRender, computed, effect, inject, signal, untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, ParamMap } from '@angular/router';
import L from 'leaflet';
import { Canton } from '../../core/canton';
import { PROVINCIA, delCanton } from '../../core/cantones';
import { Config } from '../../core/config';
import { Preferencias } from '../../core/preferencias';
import { distancia } from '../../core/unidades';
import { Tema } from '../../core/tema';
import { Icono, NombreIcono } from '../../ui/icono';
import { Pestana, Pestanas } from '../../ui/pestanas';
import { TarjetaPlegable } from '../../ui/tarjeta-plegable';
import { METRICAS, clases, formatear } from './coropleta';
import { csvViviendas, descargar } from './csv';
import { Dibujo, ZOOM_VIVIENDAS } from './dibujo';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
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

export type Panel = 'capas' | 'filtros' | 'base' | 'herramientas' | 'leyenda' | 'info';
const RIEL: { id: Panel; nombre: string; icono: NombreIcono }[] = [
  { id: 'capas', nombre: 'Capas', icono: 'capas' },
  { id: 'filtros', nombre: 'Filtros', icono: 'filtros' },
  { id: 'herramientas', nombre: 'Herramientas', icono: 'herramientas' },
  { id: 'leyenda', nombre: 'Leyenda', icono: 'leyenda' },
  { id: 'info', nombre: 'Acerca de los datos', icono: 'info' },
];
/** Los tres que comparten pestañas y buscador. */
const PESTANAS: Pestana[] = [
  { id: 'capas', texto: 'Capas', icono: 'capas' },
  { id: 'filtros', texto: 'Filtros', icono: 'filtros' },
  { id: 'base', texto: 'Mapa base', icono: 'mapa' },
];
const ESTILOS = [
  { id: 'tema', nombre: 'Según el tema' },
  { id: 'claro', nombre: 'Claro' },
  { id: 'oscuro', nombre: 'Oscuro' },
] as const;
/** Ancho del panel flotante más sus márgenes. */
const ANCHO_PANEL = 344;
const fechaCorta = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Guayaquil' });

/** `?lat=&lng=&etiqueta=`, como llegan «Ver en el mapa» de Alertas e Inspecciones. */
function puntoDeEnfoque(q: ParamMap | undefined) {
  const [lat, lng] = [q?.get('lat'), q?.get('lng')].map((v) => (v ? Number(v) : NaN));
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return { donde: L.latLng(lat, lng), etiqueta: q!.get('etiqueta')?.slice(0, 80) || 'Punto elegido' };
}

@Component({
  selector: 'app-mapa',
  imports: [FichaBarrio, Icono, Pestanas, TarjetaPlegable],
  // Sin encapsular: Leaflet crea su propio DOM
  encapsulation: ViewEncapsulation.None,
  templateUrl: './mapa.html',
  styleUrls: ['./mapa.scss', './mapa-capas.scss'],
})
export class Mapa {
  private readonly api = inject(GeolabApi);
  private readonly config = inject(Config);
  private readonly tema = inject(Tema);
  private readonly preferencias = inject(Preferencias);
  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');

  protected readonly capas = CAPAS;
  protected readonly riel = RIEL;
  protected readonly pestanas = PESTANAS;
  protected readonly estilos = ESTILOS;
  protected readonly metricas = METRICAS;
  protected readonly modos = MODOS;
  protected readonly radioM = RADIO_M;
  protected readonly distancia = (metros: number) => distancia(metros, this.preferencias.valor().distancia);
  protected readonly n = formatear;

  protected readonly canton = inject(Canton).actual;
  protected readonly simulado = inject(Simulado);
  protected readonly geobase = signal<Geobase | null>(null);
  protected readonly densidad = signal<Densidad[]>([]);
  protected readonly umbrales = signal<Umbrales | null>(null);
  protected readonly sinUmbrales = signal(false);
  protected readonly cargando = signal(true);
  protected readonly error = signal(false);
  protected readonly filtros = signal<Filtros>(SIN_FILTROS);
  protected readonly errorFiltros = signal('');
  protected readonly visibles = signal(this.preferencias.valor().capas);
  protected readonly metrica = signal<(typeof METRICAS)[number]>(METRICAS[0]);
  protected readonly modo = signal<Modo>('explorar');
  protected readonly zoom = signal(14);
  protected readonly panel = signal<Panel | null>(null);
  protected readonly cursor = signal<{ lat: number; lng: number } | null>(null);
  protected readonly regla = signal<{ texto: string; pixeles: number } | null>(null);
  protected readonly estilo = computed(() => this.preferencias.valor().mapaBase);
  protected readonly conPestanas = computed(() => PESTANAS.some((x) => x.id === this.panel()));
  protected readonly tituloPanel = computed(() => RIEL.find((r) => r.id === this.panel())?.nombre ?? 'Mapa base');
  protected readonly nombreModo = computed(() => MODOS.find((m) => m.id === this.modo())!.nombre);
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
  private enfocado = false;
  private readonly enfoque = puntoDeEnfoque(inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap);

  private readonly nombres = computed(() => new Map(this.densidad().map((d) => [d.barrio_id, d.nombre])));
  /** Los que se ven. El CSV y los datos conservan `nombres`. */
  private readonly nombresVisibles = computed(() => new Map([...this.nombres()].map(([id, n]) => [id, this.simulado.nombre(n)])));
  /** Solo lo del cantón elegido; la API entrega la geobase entera. */
  private readonly suya = computed<Geobase | null>(() => {
    const [g, canton] = [this.geobase(), this.canton()];
    return g && canton.id !== PROVINCIA ? { ...g, features: g.features.filter((f) => delCanton(canton, f.properties.canton)) } : g;
  });
  private readonly suDensidad = computed(() => this.densidad().filter((d) => delCanton(this.canton(), d.canton)));
  protected readonly listaBarrios = computed(() =>
    this.suDensidad()
      .map((d) => ({ ...d, nombre: this.simulado.nombre(d.nombre) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
  );
  protected readonly focos = computed(() => this.deCapa('focos'));
  protected readonly ovitrampas = computed(() => this.deCapa('ovitrampas'));
  private readonly viviendas = computed(() => this.deCapa('viviendas'));
  protected readonly ficha = computed(() => this.suDensidad().find((d) => d.barrio_id === this.elegido()) ?? null);
  protected readonly activo = computed(() => this.canton().conDatos);
  protected readonly escala = computed(() => clases(this.suDensidad().map((d) => d[this.metrica().id]), this.metrica()));
  protected readonly etiquetas = computed(() => etiquetas(this.filtros(), this.nombresVisibles()));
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
  /** En los demás cantones no se generan puntos que puedan pasar por casas. */
  protected readonly sinViviendas = computed(
    () => this.visibles().viviendas && this.canton().id !== PROVINCIA && !!this.geobase() && !this.cargando() && !this.viviendas().length,
  );
  protected readonly acercarParaViviendas = computed(
    () => this.visibles().viviendas && !this.sinViviendas() && this.zoom() < ZOOM_VIVIENDAS,
  );
  /**
   * Cantón sin focos con los que analizar, sin que sea por un filtro. No es lo mismo no haber leído
   * ninguna ovitrampa que haberlas leído sin encontrar huevos.
   */
  protected readonly sinFocos = computed(() => {
    const canton = this.canton();
    if (!this.activo() || canton.id === PROVINCIA || !this.geobase() || this.cargando() || this.etiquetas().length || this.focos().length) return '';
    return this.ovitrampas().some((o) => o.properties.lecturas !== 0) ? 'sin focos' : 'sin lecturas';
  });
  protected readonly filtroBarrio = computed(() => this.nombresVisibles().get(this.filtros().barrio) ?? 'Todos');
  protected readonly filtroHuevos = computed(
    () => this.etiquetas().find((e) => e.claves.includes('huevosMin'))?.texto.replace('Huevos: ', '') ?? 'Cualquiera',
  );
  protected readonly filtroPeriodo = computed(
    () => this.etiquetas().filter((e) => e.claves.includes('desde') || e.claves.includes('hasta')).map((e) => e.texto).join(' · ') || 'Todo',
  );
  protected readonly periodo = computed(() => {
    const fechas = this.focos().flatMap((f) => (f.properties.fecha ? [Date.parse(f.properties.fecha)] : []));
    return fechas.length ? `${fechaCorta.format(Math.min(...fechas))} a ${fechaCorta.format(Math.max(...fechas))}` : 'sin focos';
  });

  constructor() {
    if (!this.preferencias.valor().mapaVisto) {
      this.panel.set('capas');
      this.preferencias.cambiar({ mapaVisto: true });
    }
    afterNextRender(() => this.crear());
    // Datos y simbología
    let cantonDibujado = this.canton().id;
    effect(() => {
      const d = this.dibujo();
      const g = this.suya();
      const u = this.umbrales();
      const canton = this.canton();
      if (!d) return;
      if (canton.id !== cantonDibujado) {
        cantonDibujado = canton.id;
        this.encuadrado = false;
        untracked(() => this.cambiarCanton());
      }
      if (!g) return;
      d.datos(g, u);
      if (!this.encuadrado && untracked(this.activo)) {
        this.encuadrado = true;
        untracked(() => this.encuadrar(d));
      }
      // Después de encuadrar, para que el punto pedido gane
      if (this.enfoque && !this.enfocado) {
        this.enfocado = true;
        untracked(() => d.enfocar(this.enfoque!.donde, this.enfoque!.etiqueta));
      }
    });
    effect(() => {
      const d = this.dibujo();
      const visibles = this.visibles();
      const activo = this.activo();
      this.suya();
      if (!d) return;
      if (activo) d.mostrar(visibles);
      else d.ocultarTodo();
    });
    effect(() => {
      const d = this.dibujo();
      const densidad = this.suDensidad();
      const metrica = this.metrica();
      const escala = this.escala();
      this.suya();
      this.umbrales();
      if (d && densidad.length) d.colorear(densidad, metrica.id, escala, metrica.unidad);
    });
    effect(() => {
      const d = this.dibujo();
      const estilo = this.estilo();
      const oscuro = estilo === 'tema' ? this.tema.oscuro() : estilo === 'oscuro';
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
    return this.suya()?.features.filter((f) => f.properties.capa === capa) ?? [];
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
      {
        zoom: (z) => this.zoom.set(z),
        posicion: (p) => this.cursor.set({ lat: p.lat, lng: p.lng }),
        escala: (m, pixeles) => this.regla.set({ texto: m >= 1000 ? `${m / 1000} km` : `${m} m`, pixeles }),
      },
      this.simulado,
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

  /** Lo abierto era del cantón anterior. El encuadre a sus barrios lo hace quien dibuja. */
  private cambiarCanton(): void {
    this.soltarHerramienta();
    this.elegido.set('');
    this.plan.set(null);
    if (this.filtros().barrio) this.filtrar({ barrio: '' });
    this.dibujo()?.encuadrar(this.canton().centro, this.canton().zoom);
    if (this.modo() === 'radio') void this.cargarPlan();
  }

  private async cargarPlan(): Promise<void> {
    const canton = this.canton();
    try {
      const plan = await this.api.intervencion(canton.id === PROVINCIA ? undefined : canton.nombre);
      if (canton === this.canton()) this.plan.set(plan);
    } catch {
      this.avisoHerramienta.set('No se pudo cargar el resumen de intervención.');
    }
  }

  /** Deja libre el hueco del panel si está abierto y la pantalla es ancha. */
  private encuadrar(d: Dibujo, barrio?: string): void {
    d.margenIzquierdo = this.panel() && d.mapa.getSize().x > 700 ? ANCHO_PANEL : 24;
    d.encuadrarBarrios(barrio);
  }

  protected alternarPanel(id: Panel): void {
    const abierto = this.panel();
    // El botón «Capas» también cierra la pestaña «Mapa base», que no tiene botón propio
    this.panel.set(abierto === id || (id === 'capas' && abierto === 'base') ? null : id);
  }

  protected elegirEstilo(id: (typeof ESTILOS)[number]['id']): void {
    this.preferencias.cambiar({ mapaBase: id });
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
    this.visibles.set(this.preferencias.valor().capas);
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
      this.densidad().find((d) => [d.nombre, quitarSufijoSimulado(d.nombre)].some((n) => n.toLowerCase() === q) || d.barrio_id === q) ??
      this.densidad().find((d) => d.nombre.toLowerCase().includes(q));
    if (barrio) {
      this.elegido.set(barrio.barrio_id);
      const d = this.dibujo();
      if (d) this.encuadrar(d, barrio.barrio_id);
    } else if (!this.dibujo()?.irA(this.ovitrampas().find((o) => o.id.toLowerCase() === q)?.id ?? '')) {
      this.avisoBusqueda.set('No hay ningún barrio ni ovitrampa con ese nombre.');
    }
  }

  protected ajustar(): void {
    const d = this.dibujo();
    if (d) this.encuadrar(d, this.elegido());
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
    if (modo === 'radio' && !this.plan()) await this.cargarPlan();
  }

  private tocarPunto(f: Elemento, p: L.LatLng): void {
    if (this.modo() === 'cercanas') void this.buscarCercanas(p);
    else if (this.modo() === 'radio' && f.properties.capa === 'focos') void this.verRadio(f);
  }

  protected async verRadio(foco: Elemento): Promise<void> {
    this.avisoHerramienta.set('');
    this.panel.set('herramientas');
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
    this.panel.set('herramientas');
    try {
      const lista = await this.api.cercanas(p.lng, p.lat, this.cuantas());
      this.cercanas.set(lista);
      this.dibujo()?.cercanas(p, lista, this.distancia);
    } catch {
      this.avisoHerramienta.set('No se pudieron buscar las ovitrampas cercanas. Vuelve a intentarlo.');
    }
  }
}
