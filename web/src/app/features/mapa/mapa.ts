import {
  Component, DestroyRef, ElementRef, Injector, ViewEncapsulation, afterNextRender, computed, effect, inject, linkedSignal, signal, untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, ParamMap } from '@angular/router';
import L from 'leaflet';
import { Canton } from '../../core/canton';
import { CANTONES, PROVINCIA, delCanton } from '../../core/cantones';
import { PARTES, ParteCanton, fraseParte, nivelParte } from '../../core/partes';
import { ATRIBUCION, Punto, Territorio, cantonEn, cargarTerritorio, puntosDentro, tonos, tonosUnicos } from '../../relieve/datos-relieve';
import type { Columna, TinteCanton, ZonaParroquia } from '../../relieve/escena';
import { Lectura as LecturaRelieve, Relieve, admite3D } from '../../relieve/relieve';
import { EtiquetaRelieve, RotulosCantones } from '../../relieve/rotulos';
import { ESPERA_SECUNDARIA, Intervenciones, describir } from '../../core/intervenciones';
import { Parroquias, TEXTO_CABECERA, enParroquia } from '../../core/parroquias';
import { Config } from '../../core/config';
import { Graficos } from '../../core/graficos';
import { Preferencias } from '../../core/preferencias';
import { distancia } from '../../core/unidades';
import { Tema } from '../../core/tema';
import { Icono, NombreIcono } from '../../ui/icono';
import { PieDemo } from '../../ui/pie-demo';
import { Pestana, Pestanas } from '../../ui/pestanas';
import { TarjetaPlegable } from '../../ui/tarjeta-plegable';
import { formatear } from './simbologia';
import { csvViviendas, descargar } from './csv';
import { Dibujo, ZOOM_VIVIENDAS, poligonosDe } from './dibujo';
import { semanaEpi } from '../../core/semana';
import { Simulado, quitarPrefijoSimulado, quitarSufijoSimulado } from '../../core/simulado';
import { AvisoGraficos } from '../../ui/aviso-graficos';
import { BarraTiempo } from './barra-tiempo';
import { FichaBarrio } from './ficha-barrio';
import { DatosTrampa, FichaOvitrampa } from './ficha-ovitrampa';
import { Etiqueta, Filtros, SIN_FILTROS, etiquetas, parametros, validar } from './filtros';
import { GeolabApi, RADIO_M } from './geolab-api';
import { LecturasApi } from './lecturas';
import { Eleccion, Lapso, Lecturas, densidadDe, eleccionInicial, enLapso, lapsoDe, ovitrampasDe, prioridades, semanas, soloDelRegistro, ultimosDias, ventana } from './periodo';
import { FilaParroquia, PorParroquia } from './por-parroquia';
import { Cuentas, Prioridad, Prioridades } from './prioridades';
import { Umbrales, severidad } from './simbologia';
import { CAPAS, Capa, Cercano, Densidad, Elemento, Geobase, Intervencion, RadioDeFoco } from './tipos';

export type Modo = 'explorar' | 'radio' | 'cercanas';
const MODOS: { id: Modo; nombre: string; ayuda: string }[] = [
  { id: 'explorar', nombre: 'Explorar', ayuda: 'Toca un punto para ver sus datos.' },
  { id: 'radio', nombre: 'Radio de intervención', ayuda: `Toca un foco, o elígelo de la lista, para ver qué hay a ${RADIO_M} m.` },
  { id: 'cercanas', nombre: 'Ovitrampas cercanas', ayuda: 'Toca un punto del mapa para ver las ovitrampas más cercanas.' },
];

export type Panel = 'parroquias' | 'prioridades' | 'capas' | 'filtros' | 'base' | 'herramientas' | 'leyenda' | 'info';
const RIEL: { id: Panel; nombre: string; icono: NombreIcono }[] = [
  { id: 'parroquias', nombre: 'Parroquias', icono: 'mapa' },
  { id: 'prioridades', nombre: 'Prioridades', icono: 'ubicacion' },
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
  { id: 'base', texto: 'Fondo', icono: 'mapa' },
];
const ESTILOS = [
  { id: 'tema', nombre: 'Según el tema' },
  { id: 'claro', nombre: 'Claro' },
  { id: 'oscuro', nombre: 'Oscuro' },
] as const;
/** Ancho del panel flotante (`--panel` en mapa.scss) más sus márgenes. */
/** Los mismos cortes que las hojas de estilo, que van en `em`: con la letra del navegador más grande, llegan antes. */
const hasta = (px: number) => window.matchMedia?.(`(max-width: ${px / 16}em)`)?.matches ?? window.innerWidth <= px;
const anchoPanel = (sala: boolean) => (hasta(1100) ? (sala ? 400 : 320) : sala ? 460 : 380) + 40;
const ANCHO_FICHA = 344;
/** En el teléfono: el riel, los créditos y la hoja, que ocupa hasta el 38 % (mapa-estrecho.scss). */
const altoHoja = () => 182 + Math.round(window.innerHeight * 0.36);
/** Lo que ocupan los botones de arriba. */
const ALTO_BOTONES = 68;
/** Desde este acercamiento, en plano, mandan las calles y no el color de los cantones. */
const ZOOM_CALLES = 12;
/** Cuántos cantones llevan su cifra escrita sobre el relieve; el resto, al señalarlos. */
const CON_DETALLE = 3;
/** Lo que se espera a la cámara antes de mostrar las calles, aunque el equipo vaya lento. */
const ESPERA_CAMARA = 1500;
const diaMes = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'America/Guayaquil' });
/** «15 al 22 de diciembre»; el mes se dice dos veces solo si cambia. */
const entre = (l: Lapso) => {
  const [a, b] = [diaMes.format(l.desde), diaMes.format(l.hasta - 1)];
  return `${a.split(' de ')[1] === b.split(' de ')[1] ? a.split(' ')[0] : a} al ${b}`;
};
const fechaCorta = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Guayaquil' });

/** `?semana=AAAA-MM-DD`, como llega «Ver en el mapa» del Resumen: el domingo en que empieza. */
function semanaPedida(q: ParamMap | undefined): Eleccion | null {
  const dia = q?.get('semana');
  const ms = dia ? Date.parse(`${dia}T17:00:00Z`) : NaN;
  return Number.isFinite(ms) ? semanaEpi(new Date(ms)).inicio.getTime() : null;
}

/** `?lat=&lng=&etiqueta=`, como llegan «Ver en el mapa» de Alertas e Inspecciones. */
function puntoDeEnfoque(q: ParamMap | undefined) {
  const [lat, lng] = [q?.get('lat'), q?.get('lng')].map((v) => (v ? Number(v) : NaN));
  if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) return null;
  return { donde: L.latLng(lat, lng), etiqueta: q!.get('etiqueta')?.slice(0, 80) || 'Punto elegido' };
}

const contar = (lista: Elemento[]) => {
  const de = (e: string) => lista.filter((o) => o.properties.lectura === e).length;
  return { ovitrampas: lista.length, leidas: de('con-huevos') + de('sin-huevos'), conHuevos: de('con-huevos') };
};

@Component({
  selector: 'app-mapa',
  imports: [AvisoGraficos, BarraTiempo, FichaBarrio, FichaOvitrampa, Icono, Pestanas, PieDemo, PorParroquia, Prioridades, Relieve, RotulosCantones, TarjetaPlegable],
  host: {
    '[class.sala]': 'sala()',
    '[class.con-panel]': '!!abierto()',
    '[class.con-muelle]': '!muellePlegado()',
    '(document:fullscreenchange)': 'alCambiarPantalla()',
    '(document:keydown)': 'tecla($event)',
    '(window:resize)': 'alCambiarAncho()',
  },
  // Sin encapsular: Leaflet crea su propio DOM
  encapsulation: ViewEncapsulation.None,
  templateUrl: './mapa.html',
  styleUrls: ['./mapa.scss', './mapa-estrecho.scss', './mapa-capas.scss'],
})
export class Mapa {
  private readonly api = inject(GeolabApi);
  private readonly config = inject(Config);
  private readonly tema = inject(Tema);
  private readonly preferencias = inject(Preferencias);
  private readonly lienzo = viewChild.required<ElementRef<HTMLElement>>('lienzo');

  protected readonly capas = CAPAS;
  /** Las parroquias, solo dentro de un cantón. */
  protected readonly riel = computed(() => RIEL.filter((r) => r.id !== 'parroquias' || this.canton().id !== PROVINCIA));
  protected readonly pestanas = PESTANAS;
  protected readonly estilos = ESTILOS;
  protected readonly modos = MODOS;
  protected readonly radioM = RADIO_M;
  protected readonly distancia = (metros: number) => distancia(metros, this.preferencias.valor().distancia);
  protected readonly n = formatear;

  private readonly selector = inject(Canton);
  protected readonly canton = this.selector.actual;
  protected readonly parroquias = inject(Parroquias);
  private readonly intervenciones = inject(Intervenciones);
  protected readonly textoCabecera = TEXTO_CABECERA;
  protected readonly verParroquias = signal(true);
  /** Lo que se mira: la parroquia elegida o, sin ella, el cantón. */
  protected readonly nombreLugar = computed(() => this.parroquias.elegida()?.etiqueta ?? this.canton().nombre);
  protected readonly sinOvitrampas = computed(() => this.parroquias.activas()?.length === 0);
  private readonly raiz = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly lecturasApi = inject(LecturasApi);
  private readonly ahora = Date.now();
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
  protected readonly modo = signal<Modo>('explorar');
  protected readonly zoom = signal(14);
  protected readonly panel = signal<Panel>('prioridades');
  /** Plegar no cierra: el panel guarda lo que tenía y deja una pestaña en el borde. */
  protected readonly panelPlegado = signal(false);
  /** Dentro de un cantón las semanas empiezan plegadas, para dejar sitio al mapa; en cada caso se recuerda lo que se elija. */
  private readonly plegados = signal({ provincia: false, canton: true, sala: false });
  protected readonly enCanton = computed(() => this.canton().id !== PROVINCIA);
  private readonly dondeMuelle = computed(() => (this.sala() ? 'sala' : this.enCanton() ? 'canton' : 'provincia'));
  protected readonly muellePlegado = computed(() => this.plegados()[this.dondeMuelle()]);
  /** El panel que se ve; null si está plegado. */
  protected readonly abierto = computed(() => (this.panelPlegado() ? null : this.panel()));
  private readonly todoPlegado = computed(() => this.panelPlegado() && this.muellePlegado());
  protected readonly textoPaneles = computed(() => (this.todoPlegado() ? 'Mostrar paneles' : 'Ocultar paneles'));
  protected readonly avisoPaneles = signal('');
  private readonly seccionPanel = viewChild.required<ElementRef<HTMLElement>>('seccionPanel');
  private readonly seccionMuelle = viewChild.required<ElementRef<HTMLElement>>('seccionMuelle');
  private readonly inyector = inject(Injector);
  protected readonly regla = signal<{ texto: string; pixeles: number } | null>(null);
  protected readonly estilo = computed(() => this.preferencias.valor().mapaBase);
  protected readonly conPestanas = computed(() => PESTANAS.some((x) => x.id === this.panel()));
  protected readonly tituloPanel = computed(() => RIEL.find((r) => r.id === this.panel())?.nombre ?? 'Fondo');
  protected readonly nombreModo = computed(() => MODOS.find((m) => m.id === this.modo())!.nombre);
  protected readonly fondoRespaldo = signal(false);
  protected readonly callesOscuras = computed(() => this.estilo() === 'tema' ? this.tema.oscuro() : this.estilo() === 'oscuro');
  protected readonly elegido = signal('');
  protected readonly radio = signal<RadioDeFoco | null>(null);
  protected readonly plan = signal<Intervencion | null>(null);
  protected readonly cuantas = signal(5);
  protected readonly cercanas = signal<Cercano[] | null>(null);
  protected readonly avisoHerramienta = signal('');
  protected readonly avisoBusqueda = signal('');
  /** Ovitrampa con la ficha abierta. */
  protected readonly trampa = signal<string | null>(null);
  /** null: la que toque al abrir (7 días o la última semana con datos). */
  private readonly eleccion = signal<Eleccion | null>(semanaPedida(inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap));
  /** Los focos sin filtros: de aquí salen las semanas y la densidad de cada lapso. */
  private readonly todos = signal<Elemento[]>([]);
  private readonly lecturas = signal<Lecturas | null>(null);
  /** Nombres de las ovitrampas del mapa base sin filtrar. */
  private readonly enLaBase = signal<ReadonlySet<string>>(new Set());
  protected readonly lecturasFallidas = signal(false);
  protected readonly sala = signal(false);

  private readonly dibujo = signal<Dibujo | null>(null);
  private desde: L.LatLng | null = null;
  private pedido = 0;
  private encuadrado = false;
  private enfocado = false;
  private readonly enfoque = puntoDeEnfoque(inject(ActivatedRoute, { optional: true })?.snapshot.queryParamMap);

  private readonly nombres = computed(() => new Map(this.densidad().map((d) => [d.barrio_id, d.nombre])));
  /** Los que se ven. El CSV y los datos conservan `nombres`. */
  private readonly nombresVisibles = computed(() => new Map([...this.nombres()].map(([id, n]) => [id, quitarSufijoSimulado(n)])));
  /** Los barrios con alguna ovitrampa en la parroquia elegida; null sin parroquia. Uno puede cruzar el límite: se muestra entero. */
  private readonly barriosElegidos = computed(() => {
    const [g, nombres] = [this.geobase(), this.parroquias.nombres()];
    return nombres && new Set(g?.features.filter((f) => f.properties.capa === 'ovitrampas' && nombres.has(f.id)).map((f) => f.properties.barrio_id));
  });
  /** Solo lo del cantón o la parroquia que se eligió; la API entrega la geobase entera. */
  private readonly suya = computed<Geobase | null>(() => {
    const [g, canton] = [this.geobase(), this.canton()];
    if (!g || canton.id === PROVINCIA) return g;
    const [nombres, barrios, contorno] = [this.parroquias.nombres(), this.barriosElegidos(), this.parroquias.contornoElegido()];
    const forma = contorno && { id: contorno.id, nombre: '', poligonos: poligonosDe(contorno) };
    const dentro = ({ id, geometry, properties: p }: Elemento) => {
      if (!nombres) return true;
      if (p.capa === 'barrios') return barrios!.has(id);
      if (p.capa === 'viviendas') return !!forma && cantonEn([forma], geometry.coordinates) === 0;
      return nombres.has(p.ovitrampa_id ?? id);
    };
    return { ...g, features: g.features.filter((f) => delCanton(canton, f.properties.canton) && dentro(f)) };
  });
  private readonly conFechas = computed(() => !!this.filtros().desde || !!this.filtros().hasta);
  /** Lo decide toda la provincia, para que cambiar de cantón no cambie también de semana. */
  private readonly vigente = computed<Eleccion>(() => this.eleccion() ?? eleccionInicial(this.todos(), this.ahora));
  protected readonly elegidaEnBarra = computed(() => (this.conFechas() ? null : this.vigente()));
  private readonly lapso = computed<Lapso | null>(() => {
    if (!this.conFechas()) return lapsoDe(this.vigente(), this.ahora);
    const p = parametros(this.filtros());
    return { desde: p['desde'] ? Date.parse(p['desde']) : 0, hasta: p['hasta'] ? Date.parse(p['hasta']) + 1 : this.ahora + 1 };
  });
  private readonly delCantonElegido = computed(() => this.todos().filter((f) => delCanton(this.canton(), f.properties.canton)));
  private readonly suyos = computed(() => {
    const nombres = this.parroquias.nombres();
    return this.delCantonElegido().filter((f) => !nombres || nombres.has(f.properties.ovitrampa_id ?? f.id));
  });
  private readonly ventana = computed(() => ventana(this.todos(), this.ahora));
  protected readonly barra = computed(() => {
    const nombres = new Set(this.ovitrampas().map((o) => o.id));
    return semanas(this.ventana(), this.suyos(), this.lecturas(), nombres);
  });
  protected readonly pasado = computed(() => {
    const e = this.eleccion();
    return this.conFechas() || (typeof e === 'number' && lapsoDe(e, this.ahora).hasta <= this.ahora);
  });
  protected readonly textoPeriodo = computed(() => {
    const [e, l] = [this.vigente(), this.lapso()!];
    if (this.conFechas()) return this.filtroPeriodo();
    if (e === 'dias') return `Últimos 7 días, ${entre(l)}`;
    const semana = `Semana ${semanaEpi(new Date(e)).semana}, ${entre(l)}`;
    const ultima = this.eleccion() === null && !enLapso(this.todos(), ultimosDias(this.ahora)).length;
    return ultima ? `${semana}: la última con datos` : semana;
  });
  /** Plegada, la barra de semanas solo dice cuál se mira si no es la de ahora. */
  protected readonly textoSemanas = computed(() => {
    if (!this.enCanton()) return 'Semanas y leyenda';
    const e = this.eleccion();
    return this.conFechas() ? 'Semanas: fechas del filtro' : typeof e === 'number' ? `Semanas: la ${semanaEpi(new Date(e)).semana}` : 'Semanas';
  });
  private readonly suDensidad = computed(() => {
    const barrios = this.barriosElegidos();
    const lista = this.densidad().filter((d) => delCanton(this.canton(), d.canton) && (!barrios || barrios.has(d.barrio_id)));
    // Con fechas en Filtros la densidad ya viene calculada para ellas
    return this.conFechas() || !this.todos().length ? lista : densidadDe(lista, enLapso(this.delCantonElegido(), this.lapso()!));
  });
  protected readonly listaBarrios = computed(() =>
    this.suDensidad()
      .map((d) => ({ ...d, nombre: quitarSufijoSimulado(d.nombre) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre)),
  );
  protected readonly focos = computed(() => (this.conFechas() ? this.deCapa('focos') : enLapso(this.deCapa('focos'), this.lapso()!)));
  /** Las activas que el mapa base no trae, con el mismo filtro de barrio. */
  private readonly delRegistro = computed(() => {
    const barrio = this.filtros().barrio;
    return soloDelRegistro(this.lecturas()?.activas ?? [], this.enLaBase(), this.nombres()).filter((o) => !barrio || o.properties.barrio_id === barrio);
  });
  /** Las de toda la provincia: mientras la cámara baja a un cantón, los demás conservan sus cifras. */
  private readonly provincia = computed(() => {
    const de = (capa: Capa) => this.geobase()?.features.filter((f) => f.properties.capa === capa) ?? [];
    const focos = de('focos');
    const con = (lista: Elemento[]) => ovitrampasDe(lista, this.conFechas() ? focos : enLapso(focos, this.lapso()!), this.lecturas(), this.lapso());
    if (!this.geobase()) return [];
    const { huevosMin: min, huevosMax: max } = this.filtros();
    // El filtro de huevos lo aplica la API a las suyas; a estas, aquí
    const cumple = (o: Elemento) => (min === null || o.properties.mayor! >= min) && (max === null || o.properties.mayor! <= max);
    return [...con(de('ovitrampas')), ...con(this.delRegistro()).filter(cumple)];
  });
  private readonly delCantonConLectura = computed(() => this.provincia().filter((o) => delCanton(this.canton(), o.properties.canton)));
  protected readonly ovitrampas = computed(() => {
    const nombres = this.parroquias.nombres();
    return this.delCantonConLectura().filter((o) => !nombres || nombres.has(o.id));
  });
  /** Todo el cantón, aunque haya una parroquia elegida: así se pueden comparar. */
  protected readonly filasParroquia = computed<FilaParroquia[] | null>(() => {
    const [registro, lista] = [this.parroquias.porNombre(), this.parroquias.delCanton()];
    if (!registro || !lista.length || this.contando()) return null;
    const suyas = this.delCantonConLectura();
    const fila = (codigo: string, etiqueta: string, urbana: boolean, cual: (o: Elemento) => boolean, partida = false): FilaParroquia =>
      ({ codigo, etiqueta, urbana, tono: partida ? undefined : this.tonosParroquias().get(codigo), ...contar(suyas.filter(cual)) });
    const en = (codigo: string) => (o: Elemento) => enParroquia(codigo, registro.get(o.id));
    const filas = lista.flatMap((p) => [fila(p.codigo, p.etiqueta, false, en(p.codigo), p.cabecera && !!p.urbanas.length), ...p.urbanas.map((u) => fila(u.codigo, u.etiqueta, true, en(u.codigo)))]);
    const sin = fila('', 'Sin parroquia conocida', false, (o) => !registro.get(o.id)?.parroquia_id);
    return sin.ovitrampas ? [...filas, sin] : filas;
  });
  protected readonly totalCanton = computed(() => contar(this.delCantonConLectura()));
  protected readonly hayUrbanas = computed(() => this.parroquias.delCanton().some((p) => p.urbanas.length));
  protected readonly notasUrbanas = computed(() => this.parroquias.delCanton().flatMap((p) => p.urbanas.filter((u) => u.nota)));
  /** Por semana, para la barra de tiempo. */
  protected readonly intervencionesPorSemana = computed(() => {
    const m = new Map<number, string>();
    for (const i of this.intervenciones.delLugar()) {
      const inicio = semanaEpi(new Date(i.fecha)).inicio.getTime();
      m.set(inicio, [m.get(inicio), describir(i)].filter(Boolean).join('; '));
    }
    return m;
  });
  protected readonly intervencionesDelPeriodo = computed(() => {
    const l = this.lapso()!;
    return this.intervenciones.delLugar().filter((i) => Date.parse(i.fecha) >= l.desde && Date.parse(i.fecha) < l.hasta).map(describir);
  });
  /** Una ovitrampa con huevos se marca siempre igual, también la registrada a mano, que no trae foco. */
  private readonly focosDibujados = computed<Elemento[]>(() => {
    const conFoco = new Set(this.focos().map((f) => f.properties.ovitrampa_id));
    const sueltas = this.ovitrampas().filter((o) => o.properties.lectura === 'con-huevos' && !conFoco.has(o.id));
    return [...this.focos(), ...sueltas.map((o): Elemento => ({ ...o, id: `lectura-${o.id}`, properties: { ...o.properties, capa: 'focos', source: 'REGISTRO', ovitrampa_id: o.id, huevos: o.properties.mayor } }))];
  });
  protected readonly prioridades = computed<Prioridad[]>(() =>
    prioridades(this.ovitrampas(), this.umbrales()).map(({ id, huevos, severidad: s, elemento: { properties: p } }) => ({
      id,
      huevos,
      severidad: s,
      barrio: this.nombres().get(p.barrio_id ?? '') ?? this.simulado.codigo(p.nombre ?? id),
      canton: p.canton ?? 'Machala',
      fecha: p.fecha ? diaMes.format(new Date(p.fecha)) : '',
    })),
  );
  protected readonly contando = computed(() => !!this.geobase()?.features.length && !this.lecturas() && !this.lecturasFallidas());
  protected readonly cuentas = computed<Cuentas>(() => {
    const de = (e: string) => this.ovitrampas().filter((o) => o.properties.lectura === e).length;
    return { con: de('con-huevos'), sin: de('sin-huevos'), sinLectura: de('sin-lectura'), desconocidas: de('desconocida'),
      delEquipo: this.ovitrampas().filter((o) => o.properties.lectura === 'con-huevos' && o.properties.source === 'REGISTRO').length };
  });
  protected readonly sinPrioridades = computed(() => {
    const c = this.cuentas();
    if (this.cargando()) return 'Buscando dónde actuar…';
    if (this.error()) return 'Ahora no se sabe dónde actuar';
    if (!this.activo()) return 'Sin datos todavía';
    if (this.sinOvitrampas()) return 'Sin ovitrampas';
    if (c.sin) return `Ninguna de las ${c.sin} leídas tenía huevos`;
    return c.desconocidas ? 'Ningún foco conocido en este periodo' : 'Nadie ha leído aquí en este periodo';
  });
  protected readonly lugar = computed(() => (this.canton().id === PROVINCIA ? 'de la provincia' : `de ${this.nombreLugar()}`));
  protected readonly fichaTrampa = computed<DatosTrampa | null>(() => {
    const o = this.ovitrampas().find((x) => x.id === this.trampa());
    if (!o) return null;
    const p = o.properties;
    const suyos = this.todos().filter((f) => f.properties.ovitrampa_id === o.id);
    return {
      id: o.id,
      barrio: this.nombres().get(p.barrio_id ?? '') ?? this.simulado.codigo(p.nombre ?? o.id),
      canton: p.canton ?? 'Machala',
      lectura: p.lectura!,
      huevos: p.mayor!,
      fecha: p.fecha ? diaMes.format(new Date(p.fecha)) : '',
      conFoco: this.focos().some((f) => f.properties.ovitrampa_id === o.id),
      historia: this.ventana().map((l) => {
        const [x] = ovitrampasDe([o], enLapso(suyos, l), this.lecturas(), l);
        return { semana: semanaEpi(new Date(l.desde)).semana, estado: x.properties.lectura!, huevos: x.properties.mayor! };
      }),
    };
  });

  // ---- Relieve de la provincia ----
  protected readonly relieve = viewChild(Relieve);
  private readonly barraTiempo = viewChild(BarraTiempo);
  protected readonly atribucionRelieve = ATRIBUCION;
  /** Las mismas fuentes, en una línea; completas, en «Acerca de los datos». */
  protected readonly creditoRelieve = ATRIBUCION.replace('Ministerio de Gobierno (CONALI)', 'CONALI');
  protected readonly puede3d = signal(admite3D());
  protected readonly graficos = inject(Graficos);
  protected readonly plano = signal(false);
  /**
   * Primero el cantón se ve dividido en parroquias; las calles, solo cuando se piden. Al cambiar de cantón
   * se empieza otra vez por las parroquias. Con un punto pedido desde otra pantalla se va directo a él.
   */
  protected readonly calles = linkedSignal<string, boolean>({ source: () => this.canton().id, computation: (_, previo) => !previo && !!this.enfoque });
  protected readonly dividido = computed(() => this.canton().id !== PROVINCIA && !this.calles() && this.modo() === 'explorar');
  /** Lo que se quiere ver; `capa3d` es lo que se ve mientras la cámara llega. */
  protected readonly en3d = computed(() => this.puede3d() && !this.plano() && (this.canton().id === PROVINCIA || !this.calles()) && this.modo() === 'explorar');
  protected readonly capa3d = signal(false);
  protected readonly montado3d = signal(false);
  private readonly territorio = signal<Territorio | null>(null);
  /** Toda la provincia sin 3D: los mismos cantones, colores y nombres sobre las calles. */
  protected readonly enPlano = computed(
    () => !!this.territorio() && !this.capa3d() && this.activo() && this.canton().id === PROVINCIA && this.zoom() < ZOOM_CALLES,
  );
  protected readonly rotulosPlanos = viewChild<RotulosCantones>('rotulosPlanos');
  /** En plano, el cantón que hay bajo el cursor. */
  protected readonly bajoCursor = signal<string | null>(null);
  protected readonly lecturaRelieve = signal<LecturaRelieve | null>(null);
  protected readonly leyendaPartes = PARTES;
  protected readonly partes = computed(() => {
    const m = new Map<string, ParteCanton>();
    // Si no se sabe qué se leyó, no hay color que dar
    if (!this.lecturas()) return m;
    for (const { properties: p } of this.provincia()) {
      if (p.lectura !== 'con-huevos' && p.lectura !== 'sin-huevos') continue;
      const x = m.get(p.canton ?? 'Machala') ?? { leidas: 0, conHuevos: 0 };
      m.set(p.canton ?? 'Machala', { leidas: x.leidas + 1, conHuevos: x.conHuevos + (p.lectura === 'con-huevos' ? 1 : 0) });
    }
    return m;
  });
  /** El cantón de la primera prioridad. De una semana pasada no se dice por dónde empezar. */
  protected readonly guia = computed(() => {
    const [primera] = this.pasado() ? [] : prioridades(this.provincia(), this.umbrales());
    return primera ? (CANTONES.find((c) => c.nombre === (primera.elemento.properties.canton ?? 'Machala'))?.id ?? null) : null;
  });
  private readonly tonosCantones = computed(() => tonos(this.territorio()?.cantones ?? []));
  /** El tono solo separa un cantón de sus vecinos; el dato va en el punto junto a su nombre. */
  protected readonly tintes = computed<TinteCanton[]>(() =>
    CANTONES.filter((c) => c.id !== PROVINCIA).map((c) => ({
      id: c.id,
      color: `zona-${this.tonosCantones().get(c.id) ?? 0}`,
      sinDatos: nivelParte(this.partes().get(c.nombre)) === 'sin',
      guia: c.id === this.guia(),
    })),
  );
  private readonly formas = computed(() => this.parroquias.contornos().map((c) => ({ id: c.id, nombre: c.properties.nombre, poligonos: poligonosDe(c) })));
  /** Las cabeceras que se ven por sus urbanas: ni llevan nombre ni gastan color. */
  private readonly partidas = computed(() => new Set(this.parroquias.delCanton().filter((p) => p.cabecera && p.urbanas.length).map((p) => p.codigo)));
  /** Ninguno se repite dentro del cantón, y es el mismo en la lista, el relieve y las calles. */
  private readonly tonosParroquias = computed(() => tonosUnicos(this.formas(), this.partidas()));
  /** Lo que se rellena: con sus urbanas, la cabecera es la suma de ellas y no lleva tono propio en la lista. */
  protected readonly zonas = computed<ZonaParroquia[]>(() => (this.dividido() ? this.formas().map((f) => ({ ...f, color: `zona-${this.tonosParroquias().get(f.id)}` })) : []));
  protected readonly resaltadas = computed(() => {
    const p = this.parroquias.elegida();
    if (!p) return [];
    return [p.codigo, ...(this.parroquias.delCanton().find((x) => x.codigo === p.codigo)?.urbanas.map((u) => u.codigo) ?? [])];
  });
  protected readonly etiquetasParroquia = computed<EtiquetaRelieve[]>(() => {
    const filas = new Map((this.filasParroquia() ?? []).map((f) => [f.codigo, f]));
    const [elegida, contornos] = [this.parroquias.elegida()?.codigo, this.parroquias.contornos()];
    // La cabecera dividida no lleva nombre propio: lo llevan sus urbanas
    const partidas = this.partidas();
    return contornos
      .filter((c) => !partidas.has(c.id))
      .map((c) => {
        const f = filas.get(c.id);
        const detalle = !f ? '' : f.ovitrampas ? fraseParte(f) : 'Sin ovitrampas';
        return { id: c.id, nombre: c.properties.nombre, detalle, nivel: f && nivelParte(f), llamada: true, menor: c.id !== elegida, elegida: c.id === elegida, leidas: f?.leidas ?? 0 };
      })
      // El orden no depende de la elegida ni de la vista: así el foco del teclado no salta
      .sort((a, b) => Number(!a.leidas) - Number(!b.leidas));
  });
  protected readonly nombreBajoCursor = computed(() => {
    const l = this.lecturaRelieve();
    return l && ([l.parroquia && this.parroquias.contornos().find((c) => c.id === l.parroquia)?.properties.nombre, l.canton].filter(Boolean).join(', ') || 'Fuera de El Oro');
  });
  /** La altura se compara con la mayor de las 12 semanas: así dos semanas se pueden comparar. */
  protected readonly columnas = computed<Columna[]>(() => {
    const max = Math.max(1, ...this.todos().map((f) => f.properties.huevos ?? 0));
    const u = this.umbrales();
    const v = this.visibles();
    return (this.dividido() ? this.delCantonConLectura() : this.provincia()).filter((o) => (o.properties.lectura === 'con-huevos' ? v.focos || v.ovitrampas : v.ovitrampas)).map((o) => {
      const { lectura, mayor } = o.properties;
      const [lng, lat] = o.geometry.coordinates as [number, number];
      const tipo = lectura === 'con-huevos' || lectura === 'sin-huevos' ? lectura : 'sin-lectura';
      const sev = severidad(mayor!, u)?.toLowerCase() ?? 'media';
      return { id: o.id, lng, lat, altura: mayor! / max, tipo, color: tipo === 'con-huevos' ? `pin-${sev}` : tipo === 'sin-huevos' ? 'mapa-leida' : 'suave' };
    });
  });
  protected readonly etiquetasCanton = computed<EtiquetaRelieve[]>(() =>
    CANTONES.filter((c) => c.id !== PROVINCIA)
      .map((c) => ({ c, p: this.partes().get(c.nombre) }))
      .sort((a, b) => Number(b.c.id === this.guia()) - Number(a.c.id === this.guia()) || (b.p?.conHuevos ?? -1) - (a.p?.conHuevos ?? -1))
      .map(({ c, p }, i) => ({
        id: c.id,
        nombre: c.nombre,
        detalle: p?.leidas ? fraseParte(p) : this.contando() ? '' : 'Sin datos',
        guia: c.id === this.guia(),
        menor: i >= CON_DETALLE || !p?.conHuevos,
        apagada: this.canton().id !== PROVINCIA && this.canton().id !== c.id,
        nivel: this.lecturas() ? nivelParte(p) : undefined,
      })),
  );
  /** Lo que ocupan los avisos y filtros de arriba: ningún nombre se escribe debajo. */
  private readonly avisos = viewChild<ElementRef<HTMLElement>>('avisos');
  private readonly altoAvisos = signal(0);
  /** Los márgenes dependen del ancho: al estrechar la ventana ya abierta, los nombres buscan otro sitio. */
  private readonly ancho = signal(window.innerWidth);
  protected alCambiarAncho(): void {
    this.ancho.set(window.innerWidth);
  }
  protected readonly margenRelieve = computed(() => {
    this.ancho();
    const [panel, ficha, muelle] = [!!this.abierto(), !!this.fichaTrampa(), !this.muellePlegado()];
    // En el teléfono el panel y la ficha son hojas que suben desde abajo
    if (hasta(800)) return { izquierda: 0, derecha: 0, arriba: ALTO_BOTONES + this.altoAvisos(), abajo: panel || ficha ? altoHoja() : muelle ? 290 : 150 };
    return { izquierda: panel ? anchoPanel(this.sala()) : 0, derecha: ficha ? ANCHO_FICHA : 72, arriba: ALTO_BOTONES + this.altoAvisos(), abajo: !muelle ? (!this.enCanton() ? 72 : hasta(1440) ? 112 : 92) : (this.sala() ? 247 : hasta(1700) ? 230 : 202) };
  });
  private readonly viviendas = computed(() => this.deCapa('viviendas'));
  protected readonly ficha = computed(() => {
    const d = this.suDensidad().find((x) => x.barrio_id === this.elegido());
    return d ? { ...d, nombre: quitarSufijoSimulado(d.nombre) } : null;
  });
  protected readonly activo = computed(() => this.canton().conDatos);
  protected readonly etiquetas = computed(() => etiquetas(this.filtros(), this.nombresVisibles()));
  protected readonly nadaCumple = computed(
    () => this.etiquetas().length > 0 && !this.focos().length && !this.ovitrampas().length,
  );
  protected readonly contador = computed(() => {
    if (this.error()) return 'Sin datos';
    if (this.cargando()) return 'Cargando…';
    if (this.contando()) return 'Contando las lecturas…';
    const v = this.visibles();
    const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
    const c = this.cuentas();
    // Lo mismo que dice el panel: varias lecturas de una ovitrampa no son varios focos
    const comoElPanel = this.lecturas() && !c.desconocidas && !this.etiquetas().length;
    const partes = [
      v.focos && (comoElPanel ? !(c.con + c.sin) ? 'Sin lecturas' : `${c.con} de ${c.con + c.sin} leídas con huevos` : cuenta(this.focos().length, 'foco', 'focos')),
      v.ovitrampas && cuenta(this.ovitrampas().length, 'ovitrampa', 'ovitrampas'),
      v.viviendas && cuenta(this.viviendas().length, 'vivienda', 'viviendas'),
    ];
    if (comoElPanel && v.focos && v.ovitrampas) partes.splice(0, 2, `${partes[0]}, de ${partes[1]}`);
    return partes.filter(Boolean).join(' y ') || 'Sin capas de puntos';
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
    const { con, sin, desconocidas } = this.cuentas();
    // Las registradas a mano no están entre los focos del mapa, pero sus lecturas cuentan
    if (con) return '';
    if (sin) return 'sin focos';
    // Sin el registro de lecturas queda lo que dice la geobase
    return desconocidas && this.ovitrampas().some((o) => o.properties.lecturas !== 0) ? 'sin focos' : 'sin lecturas';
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
    this.plano.set(!!this.enfoque || this.graficos.ligero());
    afterNextRender(() => this.crear());
    // Sin los límites, el mapa plano sigue sirviendo: solo pierde el color de los cantones
    cargarTerritorio().then((t) => this.territorio.set(t), () => {});
    effect(() => {
      const [d, t] = [this.dibujo(), this.territorio()];
      if (!d || !t) return;
      d.territorio(t);
      if (this.encuadrado && untracked(this.canton).id === PROVINCIA && !this.enfoque) untracked(() => this.encuadrar(d));
    });
    effect(() => {
      const [d, tintes, ver] = [this.dibujo(), this.tintes(), this.enPlano()];
      d?.tenir(tintes);
      d?.mostrarProvincia(ver);
    });
    effect(() => this.dibujo()?.senalarCanton(this.enPlano() ? this.bajoCursor() : null));
    effect((alLimpiar) => {
      this.margenRelieve();
      this.rotulosPlanos()?.olvidar();
      // Al salir del mapa se cancela: rotularía sobre un mapa ya cerrado
      const cuadro = requestAnimationFrame(() => this.rotularPlano());
      alLimpiar(() => cancelAnimationFrame(cuadro));
    });
    // Datos y simbología
    let cantonDibujado = this.canton().id;
    effect(() => {
      const d = this.dibujo();
      const g = this.suya();
      const canton = this.canton();
      if (!d) return;
      if (canton.id !== cantonDibujado) {
        cantonDibujado = canton.id;
        this.encuadrado = false;
        untracked(() => this.cambiarCanton());
      }
      if (!g) return;
      d.datos(g);
      untracked(() => d.puntos([...this.ovitrampas(), ...this.focosDibujados()], this.umbrales()));
      if (!this.encuadrado && untracked(this.activo)) {
        this.encuadrado = true;
        untracked(() => {
          this.encuadrar(d);
          const destino = this.alLlegar;
          this.alLlegar = null;
          if (destino && d.irA(destino)) this.trampa.set(destino);
        });
      }
      // Después de encuadrar, para que el punto pedido gane
      if (this.enfoque && !this.enfocado) {
        this.enfocado = true;
        untracked(() => d.enfocar(this.enfoque!.donde, this.simulado.codigo(this.enfoque!.etiqueta)));
      }
    });
    effect(() => {
      const [d, ovitrampas, focos, u] = [this.dibujo(), this.ovitrampas(), this.focosDibujados(), this.umbrales()];
      if (d && untracked(this.suya)) untracked(() => d.puntos([...ovitrampas, ...focos], u));
    });
    effect(() => {
      const [d] = [this.dibujo(), this.abierto(), this.muellePlegado(), this.sala()];
      if (d) untracked(() => this.ocuparHueco(d));
    });
    // Lo secundario espera a que el mapa llegue al cantón, para no competir con sus datos
    effect((alLimpiar) => {
      if (this.canton().id === PROVINCIA && !this.todos().length) return;
      const espera = setTimeout(() => void this.parroquias.cargarContornos(), ESPERA_SECUNDARIA);
      alLimpiar(() => clearTimeout(espera));
    });
    effect((alLimpiar) => {
      if (!this.todos().length) return;
      const espera = setTimeout(() => void this.intervenciones.cargar(), ESPERA_SECUNDARIA);
      alLimpiar(() => clearTimeout(espera));
    });
    effect(() => {
      const [d, contornos, elegida, f] = [this.dibujo(), this.parroquias.contornos(), this.parroquias.elegida(), this.parroquias.fuentes()];
      const credito = `Parroquias: CONALI, CC BY 4.0${f?.urbanas && contornos.some((c) => c.properties.capa === 'urbana') ? `. Urbanas: ${f.urbanas.fuente} (LOTAIP 2023)` : ''}`;
      const dividido = this.dividido();
      const [tonos, partidas] = [this.tonosParroquias(), this.partidas()];
      const velos = dividido ? tonos : new Map([...tonos].filter(([id]) => !partidas.has(id)));
      d?.parroquias(this.verParroquias() || dividido ? contornos : [], elegida?.codigo ?? null, credito, velos, dividido, this.resaltadas());
    });
    let encuadrada = this.parroquias.elegida()?.codigo ?? '';
    effect(() => {
      const [d, p, contorno] = [this.dibujo(), this.parroquias.elegida(), this.parroquias.contornoElegido()];
      const codigo = p?.codigo ?? '';
      if (!d || codigo === encuadrada || (p && !contorno)) return;
      encuadrada = codigo;
      untracked(() => {
        this.soltarHerramienta();
        this.elegido.set('');
        this.trampa.set(null);
        if (this.canton().id !== PROVINCIA) this.encuadrar(d);
      });
    });
    effect(() => this.dibujo()?.elegir(this.trampa()));
    effect(() => {
      if (this.relieve()?.situacion() === 'sin-3d') this.puede3d.set(false);
    });
    effect(() => {
      // El cantón y la parroquia también mueven la cámara
      const [quiere] = [this.en3d(), this.canton(), this.parroquias.elegida()?.codigo, this.zonas(), this.relieve()?.listo()];
      untracked(() => void (quiere ? this.subir() : this.bajar()));
    });
    // Al entrar en un cantón se abre su lista de parroquias; al volver, las prioridades
    let conLista = '';
    effect(() => {
      const id = this.canton().id;
      if (id === conLista) return;
      const antes = conLista;
      conLista = id;
      untracked(() => {
        if (id !== PROVINCIA) this.panel.set('parroquias');
        else if (antes && this.panel() === 'parroquias') this.panel.set('prioridades');
      });
    });
    // Al cambiar de vista desaparece lo que se pulsó: el foco del teclado pasa al botón que la cambia
    let vistaAntes = '';
    effect(() => {
      const ahora = `${this.canton().id} ${this.calles()}`;
      const cambia = !!vistaAntes && ahora !== vistaAntes;
      vistaAntes = ahora;
      if (!cambia || !this.raiz.contains(document.activeElement)) return;
      afterNextRender(() => {
        if (document.activeElement === document.body) (this.raiz.querySelector<HTMLElement>('.vistas .cambio-vista') ?? this.raiz.querySelector<HTMLElement>('#riel-prioridades'))?.focus({ preventScroll: true });
      }, { injector: this.inyector });
    });
    // Pedir las calles, o volver a las parroquias, cambia lo que se encuadra
    let conCalles = this.calles();
    effect(() => {
      const [d, calles] = [this.dibujo(), this.calles()];
      if (!d || calles === conCalles) return;
      conCalles = calles;
      untracked(() => this.encuadrado && this.canton().id !== PROVINCIA && !this.yaEncuadrado && this.encuadrar(d));
      this.yaEncuadrado = false;
    });
    effect(() => {
      const [d, tapado] = [this.dibujo(), this.capa3d()];
      if (d) d.animar = !tapado;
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
    let fondoPuesto: boolean | null = null;
    effect(() => {
      const d = this.dibujo();
      const estilo = this.estilo();
      const oscuro = estilo === 'tema' ? this.tema.oscuro() : estilo === 'oscuro';
      // Mientras se ve el relieve no se piden calles que nadie mira
      if (!d || this.en3d() || fondoPuesto === oscuro) return;
      fondoPuesto = oscuro;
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
        punto: (f, p) => this.tocarPunto(f, p),
        mapa: (p) => {
          if (this.modo() === 'cercanas' && this.activo()) return void this.buscarCercanas(p);
          if (this.dividido()) {
            // Las urbanas van después de su cabecera: gana la última
            const suya = this.formas().filter((f) => cantonEn([f], [p.lng, p.lat]) === 0).at(-1);
            if (suya) this.tocarParroquia(suya.id);
            return;
          }
          const canton = this.modo() === 'explorar' && this.enPlano() ? this.cantonDe(p) : null;
          if (canton) this.elegirCanton(canton);
        },
        mover: (p) => this.bajoCursor.set(p && this.modo() === 'explorar' && this.enPlano() ? this.cantonDe(p) : null),
      },
      {
        zoom: (z) => this.zoom.set(z),
        escala: (m, pixeles) => this.regla.set({ texto: m >= 1000 ? `${m / 1000} km` : `${m} m`, pixeles }),
        movida: () => this.rotularPlano(),
      },
      (id) => this.simulado.codigo(id),
    );
    // El hueco cambia al aparecer avisos o al girar el móvil; Leaflet no se entera solo
    if (typeof ResizeObserver !== 'undefined') {
      const avisos = this.avisos()!.nativeElement;
      const deAvisos = new ResizeObserver(() => this.altoAvisos.set(avisos.offsetHeight > 24 ? avisos.offsetHeight + 8 : 0));
      deAvisos.observe(avisos);
      d.mapa.on('unload', () => deAvisos.disconnect());
      const observador = new ResizeObserver(() => {
        const intacta = d.intacta;
        d.mapa.invalidateSize();
        this.medirMargen(d);
        if (intacta) d.encuadrarProvincia(0.3);
      });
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
      if (!Object.keys(params).length) {
        this.todos.set(geobase.features.filter((f) => f.properties.capa === 'focos'));
        this.enLaBase.set(new Set(geobase.features.filter((f) => f.properties.capa === 'ovitrampas').map((f) => f.id)));
      }
      this.geobase.set(geobase);
      this.densidad.set(densidad);
      if (!this.lecturas() && geobase.features.length) void this.cargarLecturas();
    } catch {
      if (pedido === this.pedido) this.error.set(true);
    } finally {
      if (pedido === this.pedido) this.cargando.set(false);
    }
  }

  /** Las 12 semanas de una vez: cambiar de semana no espera a la red. */
  protected async cargarLecturas(): Promise<void> {
    if (this.pidiendoLecturas) return;
    this.pidiendoLecturas = true;
    this.lecturasFallidas.set(false);
    const v = this.ventana();
    try {
      this.lecturas.set(await this.lecturasApi.entre({ desde: Math.min(v[0].desde, ultimosDias(this.ahora).desde), hasta: Math.max(v.at(-1)!.hasta, this.ahora + 1) }));
    } catch {
      this.lecturasFallidas.set(true);
    } finally {
      this.pidiendoLecturas = false;
    }
  }
  private pidiendoLecturas = false;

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
    this.trampa.set(null);
    this.plan.set(null);
    if (this.filtros().barrio) this.filtrar({ barrio: '' });
    // En plano se vuela desde donde se está; lo hace quien encuadra
    if (this.capa3d() || !this.activo()) this.dibujo()?.encuadrar(this.canton().centro, this.canton().zoom);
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
    this.medirMargen(d);
    if (!barrio && this.canton().id === PROVINCIA) d.encuadrarProvincia();
    else {
      const contorno = !barrio && this.parroquias.contornoElegido();
      const canton = this.dividido() && this.territorio()?.cantones.find((c) => c.id === this.canton().id);
      if (contorno) d.encuadrarParroquia(contorno);
      else if (canton && !barrio) d.encuadrarCanton(canton);
      else d.encuadrarBarrios(barrio);
    }
  }

  private cantonDe({ lng, lat }: L.LatLng): string | null {
    const cantones = this.territorio()?.cantones ?? [];
    return cantones[cantonEn(cantones, [lng, lat])]?.id ?? null;
  }

  private readonly sitios = new Map<string, Punto[]>();
  /** Los nombres de los cantones sobre el mapa plano, con las mismas reglas que en el relieve. */
  protected rotularPlano(): void {
    const [d, t] = [untracked(this.dibujo), untracked(this.territorio)];
    const rotulos = untracked(this.rotulosPlanos);
    if (!d || !rotulos) return;
    const margen = untracked(this.margenRelieve);
    const formas = new Map([...(t?.cantones ?? []), ...untracked(this.formas)].map((c) => [c.id, c]));
    rotulos.colocar({
      puntosDe: (id) => {
        const canton = formas.get(id);
        if (canton && !this.sitios.has(id)) this.sitios.set(id, puntosDentro(canton));
        const puntos = (this.sitios.get(id) ?? []).map((p) => d.enPantalla(p));
        // En las calles una parroquia puede verse solo en parte, o ser pequeña: su nombre busca sitio en todo lo que se ve de ella
        return !canton || untracked(this.enPlano) ? puntos : [...puntos, ...d.trozoVisible(canton, margen)];
      },
      dentro: (id, caja) => !!formas.get(id) && d.cabeEn(formas.get(id)!, caja),
      // En plano nada se interpone: los sitios ya están dentro
      esSuyo: () => true,
      marcas: untracked(this.enPlano) ? d.cajasDeFocos() : d.cajasDePuntos(),
      margen,
    });
  }

  private medirMargen(d: Dibujo): void {
    const { x, y } = d.mapa.getSize();
    d.margenIzquierdo = this.abierto() && !hasta(800) ? anchoPanel(this.sala()) : 24;
    // En el teléfono, el panel es una hoja que tapa la mitad de abajo
    const hoja = this.abierto() || this.fichaTrampa() ? altoHoja() : this.muellePlegado() ? 200 : 340;
    d.margenAbajo = hasta(800) ? hoja : this.muellePlegado() ? 88 : y > 700 ? 198 : 112;
  }

  /** Al plegar o abrir un panel, las calles se corren al centro del hueco sin cambiar de escala. */
  private ocuparHueco(d: Dibujo): void {
    const [izquierda, abajo] = [d.margenIzquierdo, d.margenAbajo];
    this.medirMargen(d);
    if (d.intacta) return d.encuadrarProvincia(0.34);
    if (this.encuadrado) d.correr((izquierda - d.margenIzquierdo) / 2, (d.margenAbajo - abajo) / 2);
  }

  /** Muestra el relieve y lleva la cámara a lo elegido: la provincia, un cantón o una parroquia. */
  private async subir(): Promise<void> {
    this.montado3d.set(true);
    this.capa3d.set(true);
    const [r, canton, parroquia] = [this.relieve(), this.canton().id, this.parroquias.elegida()?.codigo ?? ''];
    if (!r?.listo()) return;
    // Los contornos pueden llegar después que el cantón: no se repite el mismo vuelo
    const destino = `${canton} ${this.zonas().some((z) => z.id === parroquia) ? parroquia : ''}`.trim();
    const antes = this.camaraEn;
    if (destino === antes) return;
    this.camaraEn = destino;
    // La primera vez, la escena ya llega sola a la provincia
    if (antes === null && canton === PROVINCIA) return;
    if (canton === PROVINCIA) await r.irAProvincia();
    else if (destino.includes(' ')) await r.irAParroquia(parroquia);
    else await r.irACanton(canton);
  }
  private camaraEn: string | null = null;

  /** La cámara baja hasta el cantón y ahí aparecen las calles. */
  private async bajar(): Promise<void> {
    const r = this.relieve();
    if (!this.capa3d()) return;
    const canton = this.canton().id;
    const yaEsta = this.camaraEn?.split(' ')[0] === canton;
    this.camaraEn = '';
    if (canton !== PROVINCIA && r?.listo() && !yaEsta) await Promise.race([r.irACanton(canton), new Promise((fin) => setTimeout(fin, ESPERA_CAMARA))]);
    if (this.en3d()) return;
    this.capa3d.set(false);
    // En modo ligero no se queda con la tarjeta gráfica ocupada
    if (this.graficos.ligero()) setTimeout(() => this.en3d() || this.montado3d.set(false), 600);
  }

  protected elegirCanton(id: string): void {
    this.selector.elegir(id);
  }

  /** Un lugar ya encuadrado (una ovitrampa, un barrio) no se cambia por el cantón entero. */
  private yaEncuadrado = false;
  protected verCalles(encuadrado = false): void {
    if (this.calles()) return;
    this.yaEncuadrado = encuadrado;
    this.calles.set(true);
  }

  /** De las calles, otra vez al cantón dividido. */
  protected verDivision(): void {
    this.trampa.set(null);
    if (this.modo() !== 'explorar') void this.cambiarModo('explorar');
    this.calles.set(false);
  }

  /** Primer toque: se resalta. El segundo sobre la misma baja a sus calles. */
  protected tocarParroquia(codigo: string): void {
    if (this.parroquias.elegida()?.codigo === codigo) this.verCalles();
    else this.parroquias.elegir(codigo);
  }

  protected elegirPeriodo(e: Eleccion): void {
    this.eleccion.set(e);
    if (this.conFechas()) this.filtrar({ desde: '', hasta: '' });
    else this.soltarHerramienta();
  }

  private alLlegar: string | null = null;

  protected abrirTrampa(id: string): void {
    this.elegido.set('');
    this.trampa.set(id);
    if (this.en3d()) {
      if (this.canton().id === PROVINCIA) void this.relieve()?.irACanton(this.idCanton(id));
    }
    else {
      this.desdeProvincia ||= this.enPlano();
      this.irATrampa(id);
    }
  }
  /** La ovitrampa se abrió viendo toda la provincia: al cerrar la ficha se vuelve a ella. */
  private desdeProvincia = false;

  protected cerrarTrampa(): void {
    this.trampa.set(null);
    if (this.en3d()) {
      if (this.canton().id === PROVINCIA) void this.relieve()?.irAProvincia();
    }
    else if (this.desdeProvincia && this.canton().id === PROVINCIA) this.encuadrar(this.dibujo()!);
    this.desdeProvincia = false;
  }

  private idCanton(trampa: string): string {
    const nombre = this.ovitrampas().find((o) => o.id === trampa)?.properties.canton ?? 'Machala';
    return CANTONES.find((c) => c.nombre === nombre)?.id ?? PROVINCIA;
  }

  private irATrampa(id: string): boolean {
    const d = this.dibujo();
    if (!d) return false;
    this.medirMargen(d);
    return d.irA(id);
  }

  /** Desde el relieve baja a las calles del cantón y se detiene en la ovitrampa. */
  protected acercarTrampa(id: string): void {
    if (!this.en3d()) return void this.irATrampa(id);
    const canton = this.idCanton(id);
    if (canton === this.canton().id) this.irATrampa(id);
    else {
      this.alLlegar = id;
      this.selector.elegir(canton);
    }
    this.verCalles(true);
  }

  protected radioDeTrampa(id: string): void {
    const foco = this.focos().find((f) => f.properties.ovitrampa_id === id);
    if (!foco) return;
    void this.cambiarModo('radio');
    void this.verRadio(foco);
  }

  // ---- Modo sala: pantalla completa, letra grande y avance a mano ----
  protected async alternarSala(): Promise<void> {
    const entra = !this.sala();
    this.sala.set(entra);
    if (entra) this.panel.set('prioridades');
    try {
      if (entra) await this.raiz.requestFullscreen?.();
      else if (document.fullscreenElement) await document.exitFullscreen();
    } catch {
      // Sin permiso para pantalla completa sirve igual, dentro de la ventana
    }
  }

  protected alCambiarPantalla(): void {
    if (!document.fullscreenElement) this.sala.set(false);
  }

  protected plegarMuelle(plegar: boolean): void {
    this.plegados.update((p) => ({ ...p, [this.dondeMuelle()]: plegar }));
  }

  /** Los dos a la vez: con alguno abierto los pliega; con los dos plegados los abre. */
  protected alternarPaneles(): void {
    const plegar = !this.todoPlegado();
    const conFoco = [this.seccionPanel(), this.seccionMuelle()].some((s) => s.nativeElement.contains(document.activeElement));
    this.panelPlegado.set(plegar);
    this.plegarMuelle(plegar);
    this.avisoPaneles.set(plegar ? 'Paneles ocultos' : 'Paneles a la vista');
    // Lo plegado no puede quedarse con el foco
    if (plegar && conFoco) afterNextRender(() => this.raiz.querySelector<HTMLElement>('.alternar-paneles')?.focus(), { injector: this.inyector });
  }

  protected tecla(e: KeyboardEvent): void {
    // Con Alt: no choca con escribir en un campo, con las flechas del modo sala ni con el lector de pantalla
    if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.key.toLowerCase() === 'p') {
      e.preventDefault();
      if (!e.repeat) this.alternarPaneles();
      return;
    }
    if (!this.sala() || (e.target as HTMLElement).matches?.('input, select, textarea')) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') this.barraTiempo()?.mover(e.key === 'ArrowLeft' ? -1 : 1);
    else if (e.key === 'Escape') this.sala.set(false);
  }

  protected pasarPrioridad(paso: number): void {
    const lista = this.prioridades();
    const i = lista.findIndex((p) => p.id === this.trampa());
    const siguiente = lista[i < 0 ? 0 : (i + paso + lista.length) % lista.length];
    if (siguiente) this.abrirTrampa(siguiente.id);
  }

  protected alternarPanel(id: Panel): void {
    const abierto = this.abierto();
    // El botón «Capas» también pliega la pestaña «Fondo», que no tiene botón propio
    if (abierto === id || (id === 'capas' && abierto === 'base')) this.panelPlegado.set(true);
    else this.abrirPanel(id);
  }

  private abrirPanel(id: Panel): void {
    this.panel.set(id);
    this.panelPlegado.set(false);
  }

  protected elegirEstilo(id: (typeof ESTILOS)[number]['id']): void {
    this.preferencias.cambiar({ mapaBase: id });
  }

  private aplicar(filtros: Filtros): void {
    const error = validar(filtros);
    this.errorFiltros.set(error ?? '');
    if (error) return;
    this.filtros.set(filtros);
    this.trampa.set(null);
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

  protected buscar(evento: Event, texto: string): void {
    evento.preventDefault();
    this.avisoBusqueda.set('');
    const q = texto.trim().toLowerCase();
    if (!q) return;
    const barrio =
      this.densidad().find((d) => [d.nombre, quitarSufijoSimulado(d.nombre)].some((n) => n.toLowerCase() === q) || d.barrio_id === q) ??
      this.densidad().find((d) => d.nombre.toLowerCase().includes(q));
    const trampa = this.ovitrampas().find((o) => [o.id, quitarPrefijoSimulado(o.id)].some((c) => c.toLowerCase() === q))?.id;
    if (barrio) {
      this.plano.set(true);
      this.verCalles(true);
      this.trampa.set(null);
      this.elegido.set(barrio.barrio_id);
      const d = this.dibujo();
      if (d) this.encuadrar(d, barrio.barrio_id);
    } else if (trampa) {
      this.abrirTrampa(trampa);
    } else {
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
    this.trampa.set(null);
    if (modo === 'radio' && !this.plan()) await this.cargarPlan();
  }

  private tocarPunto(f: Elemento, p: L.LatLng): void {
    if (this.modo() === 'explorar' && f.properties.capa !== 'viviendas') this.abrirTrampa(f.properties.ovitrampa_id ?? f.id);
    else if (this.modo() === 'cercanas') void this.buscarCercanas(p);
    else if (this.modo() === 'radio' && f.properties.capa === 'focos') {
      if (this.focos().includes(f)) void this.verRadio(f);
      else this.avisoHerramienta.set('Esta ovitrampa se registró a mano: no hay viviendas a su alrededor en el mapa.');
    }
  }

  protected async verRadio(foco: Elemento): Promise<void> {
    this.avisoHerramienta.set('');
    this.abrirPanel('herramientas');
    try {
      const radio = await this.api.viviendasDeFoco(foco.id);
      this.radio.set(radio);
      const [lng, lat] = foco.geometry.coordinates;
      this.dibujo()?.radio(L.latLng(lat, lng), radio.radio_m, radio.viviendas);
    } catch {
      this.avisoHerramienta.set(`No se pudo calcular el radio del foco ${this.simulado.codigo(foco.id)}. Vuelve a intentarlo.`);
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
    this.abrirPanel('herramientas');
    try {
      const lista = await this.api.cercanas(p.lng, p.lat, this.cuantas());
      this.cercanas.set(lista);
      this.dibujo()?.cercanas(p, lista, this.distancia);
    } catch {
      this.avisoHerramienta.set('No se pudieron buscar las ovitrampas cercanas. Vuelve a intentarlo.');
    }
  }
}
