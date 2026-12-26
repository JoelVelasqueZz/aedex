/** Todo lo que toca Leaflet: paneles, teselas y capas del mapa. */
import L from 'leaflet';
import { LIMITES_EL_ORO } from '../../core/cantones';
import { quitarSufijoSimulado } from '../../core/simulado';
import { Proveedor, Teselas } from '../../core/config';
import { conMovimiento } from '../../core/movimiento';
import { codigoCorto } from './periodo';
import { Umbrales, simbolo } from './simbologia';
import type { Contorno } from '../../core/parroquias';
import { CantonGeo, Punto, cantonEn, limites, type Territorio } from '../../relieve/datos-relieve';
import type { TinteCanton } from '../../relieve/escena';
import type { Caja, Margen } from '../../relieve/rotulos';
import { ProvinciaPlana } from './provincia-plana';
import { Capa, Cercano, Elemento, Geobase } from './tipos';

/** Desde este zoom se dibujan las viviendas: antes tapan lo importante. */
/** Los botones de arriba más lo que sube un marcador desde su punta: ninguno queda cortado al encuadrar. */
const SOBRE_PUNTA = 116;

export const ZOOM_VIVIENDAS = 16;
/** Fallos de teselas seguidos antes de pasar al proveedor de respaldo. */
const FALLOS_TOLERADOS = 4;

/** Píxeles por debajo de los que dos cifras se pisan. */
const SEPARACION = 28;

/** De abajo arriba. Los nombres de cantones y parroquias van aparte, encima del mapa (rotulos.ts). */
const PANELES = { cantones: 405, parroquias: 407, resaltes: 420, viviendas: 430, ovitrampas: 610, focos: 620 };

/** Los barrios no se dibujan: sus recuadros tapaban las parroquias. */
type CapaDibujada = Exclude<Capa, 'barrios'>;

/** Solo para viviendas: ovitrampas y barrios abren su ficha. Con textContent, nunca como HTML. */
export function popup({ id, properties: p }: Elemento, barrios: Map<string, string>): HTMLElement {
  const caja = document.createElement('div');
  caja.appendChild(document.createElement('strong')).textContent = `Vivienda ${id}`;
  if (p.barrio_id) caja.appendChild(document.createElement('div')).textContent = quitarSufijoSimulado(barrios.get(p.barrio_id) ?? p.barrio_id);
  return caja;
}

/** El marcador de un foco: una punta sobre el lugar y dentro, los huevos. */
const MARCADOR = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39C13.5 34 3 24.500 3 15.500a13 13 0 1 1 26 0C29 24.500 18.500 34 16 39z"/></svg>';

const posicion = ([lng, lat]: [number, number]) => L.latLng(lat, lng);

export const poligonosDe = ({ geometry: g }: Contorno): Punto[][][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

export interface Acciones {
  punto(elemento: Elemento, posicion: L.LatLng): void;
  mapa(posicion: L.LatLng): void;
  /** El cursor pasa por aquí; null al salir. */
  mover(posicion: L.LatLng | null): void;
}

/** Lo que el mapa va contando: zoom y escala en pantalla. */
export interface Vista {
  zoom(nivel: number): void;
  escala(metros: number, pixeles: number): void;
  /** Cambió lo que se ve: los rótulos de los cantones se recolocan. */
  movida(): void;
}

/** De lejos, la provincia entera cabe junto a los paneles aunque asomen los vecinos. */
const holgados = (ancho: number) => L.latLngBounds(LIMITES_EL_ORO).pad(ancho > 800 ? 1.2 : 4);

const PASOS = [5, 2, 1];
/** Mayor distancia «redonda» que no pasa de `metros`. */
const redondear = (metros: number) => {
  const base = 10 ** Math.floor(Math.log10(metros));
  return (PASOS.find((p) => p * base <= metros) ?? 1) * base;
};

export class Dibujo {
  readonly mapa: L.Map;
  /** Píxeles que tapa el panel de la izquierda al encuadrar. */
  margenIzquierdo = 24;
  /** Píxeles que tapa la barra de tiempo. */
  margenAbajo = 112;
  private base?: L.TileLayer;
  private vigia?: PerformanceObserver;
  /** Mientras el relieve tapa el lienzo no hay nada que animar. */
  animar = true;
  private readonly grupos: Record<CapaDibujada, L.FeatureGroup>;
  private readonly resaltes = L.layerGroup();
  private readonly enfoque = L.layerGroup();
  /** Dónde está cada barrio: no se dibuja, pero el buscador y el encuadre lo usan. */
  private readonly lugares = new Map<string, L.LatLngBounds>();
  private readonly marcadores = new Map<string, L.Marker>();
  /** Los nombres se recolocan cuando cambian los puntos. */
  private alMover: () => void = () => {};
  private visibles: Record<Capa, boolean> = { barrios: true, focos: true, ovitrampas: true, viviendas: false };
  private barrios = new Map<string, string>();
  /** Cantón sin datos: ni el zoom vuelve a mostrar capas. */
  private oculto = false;

  constructor(
    contenedor: HTMLElement,
    centro: [number, number],
    zoom: number,
    private readonly teselas: Teselas,
    private readonly acciones: Acciones,
    vista: Vista,
    /** Cómo se lee un código en pantalla. */
    private readonly codigo: (id: string) => string = (id) => id,
  ) {
    this.mapa = L.map(contenedor, {
      center: centro,
      zoom,
      minZoom: 8,
      maxZoom: teselas.maxZoom,
      maxBounds: LIMITES_EL_ORO,
      // Cuartos de nivel: los barrios encuadran más de cerca
      zoomSnap: 0.25,
      zoomDelta: 0.5,
      zoomControl: false,
    });
    // Abajo a la derecha: arriba están el riel y el panel
    this.mapa.attributionControl.setPrefix(false);
    L.control.zoom({ position: 'bottomright', zoomInTitle: 'Acercar', zoomOutTitle: 'Alejar' }).addTo(this.mapa);
    for (const [nombre, z] of Object.entries(PANELES)) this.mapa.createPane(nombre).style.zIndex = String(z);
    this.grupos = {
      focos: L.featureGroup(),
      ovitrampas: L.featureGroup(),
      viviendas: L.featureGroup(),
    };
    this.resaltes.addTo(this.mapa);
    this.enfoque.addTo(this.mapa);
    this.mapa.on('click', (e: L.LeafletMouseEvent) => this.acciones.mapa(e.latlng));
    this.mapa.on('mousemove', (e: L.LeafletMouseEvent) => this.acciones.mover(e.latlng));
    this.mapa.on('mouseout', () => this.acciones.mover(null));
    this.alMover = () => vista.movida();
    this.mapa.on('move zoomend resize', this.alMover);
    for (const gesto of ['mousedown', 'touchstart', 'wheel', 'keydown']) contenedor.addEventListener(gesto, () => (this.intacta = false), { capture: true, passive: true });
    this.mapa.on('zoomend', () => {
      this.mapa.options.maxBounds = this.mapa.getZoom() < 11 && this.plana ? holgados(this.mapa.getSize().x) : this.alcance(this.mapa.getZoom());
      if (!this.oculto) {
        this.mostrar(this.visibles);
        this.despejar();
      }
      vista.zoom(this.mapa.getZoom());
    });
    const medir = () => {
      const y = this.mapa.getSize().y / 2;
      const metros = this.mapa.distance(this.mapa.containerPointToLatLng([0, y]), this.mapa.containerPointToLatLng([100, y]));
      if (metros > 0) vista.escala(redondear(metros), Math.round((100 * redondear(metros)) / metros));
    };
    this.mapa.on('moveend', medir);
    vista.zoom(zoom);
    medir();
  }

  /**
   * Solo las teselas visibles, sin precarga. Si el proveedor falla, pasa al de respaldo. Con un 401
   * o un 429 manda igual una imagen de error y Leaflet la da por buena: por eso se mira también el
   * estado de la respuesta. El navegador solo lo deja ver (si no, da 0) cuando la imagen se pide con
   * CORS: el proveedor principal tiene que permitirlo, como hace Stadia.
   */
  fondo(oscuro: boolean, alFallar: () => void): void {
    this.vigia?.disconnect();
    const poner = ({ url, atribucion }: Proveedor, crossOrigin = false) => {
      this.base?.remove();
      return (this.base = L.tileLayer(url, {
        attribution: atribucion,
        maxZoom: this.teselas.maxZoom,
        updateWhenIdle: true,
        keepBuffer: 1,
        crossOrigin,
      }).addTo(this.mapa));
    };
    let fallos = 0;
    let caido = false;
    const caer = () => {
      if (caido) return;
      caido = true;
      this.vigia?.disconnect();
      poner(this.teselas.respaldo);
      alFallar();
    };
    const principal = oscuro ? this.teselas.oscuro : this.teselas.claro;
    if (typeof PerformanceObserver !== 'undefined') {
      const origen = new URL(principal.url.replace('{s}', 'a').replace(/[{}]/g, ''), location.href).origin;
      this.vigia = new PerformanceObserver((lista) => {
        for (const e of lista.getEntries() as PerformanceResourceTiming[]) {
          if (e.responseStatus >= 400 && e.name.startsWith(origen)) return caer();
        }
      });
      this.vigia.observe({ type: 'resource' });
    }
    poner(principal, true)
      .on('tileload', () => (fallos = 0))
      .on('tileerror', () => {
        if (++fallos >= FALLOS_TOLERADOS) caer();
      });
  }

  /** Lugar de los barrios y viviendas: no cambian con la semana. */
  datos(g: Geobase): void {
    this.grupos.viviendas.clearLayers();
    this.lugares.clear();
    const de = (capa: Capa) => g.features.filter((f) => f.properties.capa === capa);
    this.barrios = new Map(de('barrios').map((f) => [f.id, f.properties.nombre ?? f.id]));

    for (const f of de('barrios')) this.lugares.set(f.id, L.latLngBounds((f.geometry.coordinates[0] as [number, number][]).map(posicion)));
    for (const f of de('viviendas')) {
      L.circleMarker(posicion(f.geometry.coordinates), { pane: 'viviendas', radius: 4, className: 'vivienda' })
        .bindPopup(() => popup({ ...f, id: this.codigo(f.id) }, this.barrios))
        .addTo(this.grupos.viviendas);
    }
    this.mostrar(this.visibles);
  }

  /** Ovitrampas y focos del lapso elegido. */
  puntos(elementos: Elemento[], umbrales: Umbrales | null): void {
    this.grupos.ovitrampas.clearLayers();
    this.grupos.focos.clearLayers();
    this.marcadores.clear();
    for (const capa of ['ovitrampas', 'focos'] as const) {
      for (const f of elementos.filter((x) => x.properties.capa === capa)) {
        const huevos = (capa === 'focos' ? f.properties.huevos : f.properties.mayor) ?? 0;
        const s = simbolo(capa, huevos, umbrales, f.properties.lectura);
        const trampa = capa === 'focos' ? (f.properties.ovitrampa_id ?? f.id) : f.id;
        const corto = codigoCorto(trampa);
        const barrio = f.properties.barrio_id && this.barrios.get(f.properties.barrio_id);
        const nombre = `${corto === trampa || !barrio ? `Ovitrampa ${this.codigo(trampa)}` : `${quitarSufijoSimulado(barrio)}, ${corto}`}: ${s.titulo}`;
        const alto = capa === 'focos' ? s.tamano * 1.25 : s.tamano;
        const m = L.marker(posicion(f.geometry.coordinates), {
          pane: capa,
          title: nombre,
          alt: nombre,
          keyboard: true,
          // La de más huevos, por delante
          zIndexOffset: huevos * 10,
          icon: L.divIcon({
            className: s.clase,
            html: capa === 'focos' ? `${MARCADOR}<b>${huevos}</b>` : f.properties.lectura === 'desconocida' ? '<b>?</b>' : '',
            iconSize: [s.tamano, alto],
            iconAnchor: [s.tamano / 2, capa === 'focos' ? alto : alto / 2],
          }),
        });
        m.on('click', () => this.acciones.punto(f, m.getLatLng()));
        m.addTo(this.grupos[capa]);
        this.marcadores.set(f.id, m);
      }
    }
    if (!this.oculto) this.mostrar(this.visibles);
    this.elegir(this.elegida);
    this.despejar();
    this.alMover();
  }

  /** Donde dos marcadores chocan, el de más huevos conserva la cifra y el otro queda en pequeño. */
  private despejar(): void {
    const puestos: L.Point[] = [];
    const focos = (this.grupos.focos.getLayers() as L.Marker[]).sort((a, b) => b.options.zIndexOffset! - a.options.zIndexOffset!);
    for (const m of focos) {
      const p = this.mapa.latLngToContainerPoint(m.getLatLng());
      const tapado = puestos.some((o) => o.distanceTo(p) < SEPARACION);
      m.getElement()?.classList.toggle('cubierto', tapado);
      if (!tapado) puestos.push(p);
    }
  }

  private elegida: string | null = null;
  /** Señala una ovitrampa; la onda sale una sola vez. */
  elegir(id: string | null): void {
    this.elegida = id;
    for (const m of this.marcadores.values()) m.getElement()?.classList.toggle('elegida', false);
    if (id) this.marcadores.get(id)?.getElement()?.classList.add('elegida');
  }

  mostrar(visibles: Record<Capa, boolean>): void {
    this.visibles = visibles;
    this.oculto = false;
    for (const [capa, grupo] of Object.entries(this.grupos) as [CapaDibujada, L.FeatureGroup][]) {
      const ver = visibles[capa] && (capa !== 'viviendas' || this.mapa.getZoom() >= ZOOM_VIVIENDAS);
      if (ver) grupo.addTo(this.mapa);
      else grupo.remove();
    }
  }

  ocultarTodo(): void {
    this.oculto = true;
    Object.values(this.grupos).forEach((x) => x.remove());
    this.limpiarHerramienta();
  }

  encuadrar(centro: [number, number], zoom: number): void {
    this.intacta = false;
    this.mapa.setView(centro, zoom, { animate: false });
  }

  // ---- Parroquias ----
  private limitesParroquias?: L.LayerGroup;
  private creditoParroquias = '';
  /**
   * Cada parroquia con su tono y su límite. `rellenas`: el cantón dividido, antes de ver sus calles; si no,
   * el tono es un velo que las deja ver. Sin tono (la cabecera que se ve por sus urbanas) queda el límite.
   * `resaltadas`: la elegida y, si es una cabecera, sus urbanas; las demás se atenúan.
   * Los nombres los pone RotulosCantones.
   */
  parroquias(contornos: Contorno[], elegida: string | null, credito: string, tonos: ReadonlyMap<string, number>, rellenas: boolean, resaltadas: readonly string[]): void {
    this.limitesParroquias?.remove();
    if (this.creditoParroquias) this.mapa.attributionControl?.removeAttribution(this.creditoParroquias);
    this.creditoParroquias = contornos.length ? credito : '';
    if (!contornos.length) return;
    this.mapa.attributionControl?.addAttribution(credito);
    this.limitesParroquias = L.layerGroup().addTo(this.mapa);
    const trazar = (c: Contorno, clase: string) => L.geoJSON(c as never, { pane: 'parroquias', interactive: false, style: { className: clase } } as L.GeoJSONOptions).addTo(this.limitesParroquias!);
    const apagada = (c: Contorno) => (resaltadas.length && !resaltadas.includes(c.id) ? ' apagada' : '');
    // La elegida, al final: su trazo queda por encima del de sus vecinas
    const orden = [...contornos].sort((a, b) => Number(a.id === elegida) - Number(b.id === elegida));
    // Un borde del color contrario bajo cada límite: así no se confunde con una calle
    if (!rellenas) for (const c of orden) trazar(c, `borde-parroquia ${c.properties.capa}${c.id === elegida ? ' actual' : ''}${apagada(c)}`);
    for (const c of orden) {
      const tono = tonos.get(c.id);
      trazar(c, `parroquia ${c.properties.capa}${tono === undefined ? '' : ` ${rellenas ? 'rellena' : 'velo'} zona-${tono}`}${c.id === elegida ? ' actual' : ''}${apagada(c)}`);
    }
  }

  encuadrarCanton(c: CantonGeo): void {
    const [o, s, e, n] = limites(c);
    this.volar(L.latLngBounds([s, o], [n, e]), { paddingTopLeft: [this.margenIzquierdo, SOBRE_PUNTA], paddingBottomRight: [96, this.margenAbajo] });
  }

  encuadrarParroquia(c: Contorno): void {
    const limites = L.geoJSON(c as never).getBounds();
    if (limites.isValid()) this.volar(limites, { paddingTopLeft: [this.margenIzquierdo, SOBRE_PUNTA], paddingBottomRight: [96, this.margenAbajo] });
  }

  // ---- La provincia en plano ----
  private plana?: ProvinciaPlana;
  /** Encuadrada por el panel y sin que nadie la haya movido: puede reajustarse sola. */
  intacta = false;

  territorio(t: Territorio): void {
    this.plana = new ProvinciaPlana(this.mapa, t);
  }

  tenir(tintes: TinteCanton[]): void {
    this.plana?.tenir(tintes);
  }

  senalarCanton(id: string | null): void {
    this.plana?.senalar(id);
  }

  mostrarProvincia(ver: boolean): void {
    this.plana?.mostrar(ver);
  }

  encuadrarProvincia(segundos = 0.9): void {
    if (!this.plana) return this.encuadrarBarrios();
    this.mapa.options.maxBounds = holgados(this.mapa.getSize().x);
    this.volar(this.plana.limites, { paddingTopLeft: [this.margenIzquierdo, 72], paddingBottomRight: [this.mapa.getSize().x > 800 ? 84 : 24, this.margenAbajo] }, segundos);
    this.intacta = true;
  }

  enPantalla([lng, lat]: [number, number]): L.Point {
    return this.mapa.latLngToContainerPoint([lat, lng]);
  }

  /** Lo que ocupan las ovitrampas con huevos, para que ningún nombre las tape. */
  cajasDeFocos(): Caja[] {
    return (this.grupos.focos.getLayers() as L.Marker[]).map((m) => {
      const p = this.mapa.latLngToContainerPoint(m.getLatLng());
      return { x: p.x - 9, y: p.y - 22, ancho: 18, alto: 24 };
    });
  }

  /** Puntos de una zona que caen en el hueco libre, de los más metidos a los del borde y, a igualdad, desde el centro. Si se ve entera, no cambian al mover el mapa. */
  trozoVisible(zona: CantonGeo, m: Margen): { x: number; y: number }[] {
    const { x: w, y: h } = this.mapa.getSize();
    const [o, s, e, n] = limites(zona);
    const [a, b] = [this.enPantalla([o, n]), this.enPantalla([e, s])];
    const [x0, y0] = [Math.max(a.x, m.izquierda), Math.max(a.y, m.arriba ?? 0)];
    const [ancho, alto] = [Math.min(b.x, w - m.derecha) - x0, Math.min(b.y, h - m.abajo) - y0];
    if (ancho <= 0 || alto <= 0) return [];
    const [columnas, filas] = [16, 12];
    const dentro = (c: number, f: number) => {
      const p = { x: x0 + ((c + 0.5) * ancho) / columnas, y: y0 + ((f + 0.5) * alto) / filas };
      return this.enZona(zona, p.x, p.y) ? p : null;
    };
    const rejilla = Array.from({ length: filas }, (_, f) => Array.from({ length: columnas }, (_, c) => dentro(c, f)));
    const alCentro = (p: { x: number; y: number }) => Math.hypot(p.x - x0 - ancho / 2, p.y - y0 - alto / 2);
    const metido = (c: number, f: number) => [-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => !!rejilla[f + a]?.[c + b])).filter(Boolean).length;
    return rejilla.flatMap((fila, f) => fila.map((p, c) => ({ p, n: metido(c, f) }))).filter((x) => x.p).sort((a, b) => b.n - a.n || alCentro(a.p!) - alCentro(b.p!)).map((x) => x.p!);
  }

  private enZona(zona: CantonGeo, x: number, y: number): boolean {
    const { lat, lng } = this.mapa.containerPointToLatLng([x, y]);
    return cantonEn([zona], [lng, lat]) === 0;
  }

  /** ¿La caja entera cae dentro de la zona? Se miran las esquinas y el medio de cada lado largo. */
  cabeEn(zona: CantonGeo, { x, y, ancho, alto }: Caja): boolean {
    return [0, 0.5, 1].every((k) => this.enZona(zona, x + k * ancho, y) && this.enZona(zona, x + k * ancho, y + alto));
  }

  /** Lo que ocupa cada punto que se ve, con su tamaño de ahora. */
  cajasDePuntos(): Caja[] {
    const lejos = this.mapa.getZoom() < 12;
    return [...this.marcadores.values()].filter((m) => this.mapa.hasLayer(m)).map((m) => {
      const { iconSize, iconAnchor } = m.options.icon!.options;
      const [[ancho, alto], [ax, ay]] = [iconSize as L.PointTuple, iconAnchor as L.PointTuple];
      const p = this.mapa.latLngToContainerPoint(m.getLatLng());
      const k = ay === alto && (lejos || m.getElement()?.classList.contains('cubierto')) ? 0.55 : 1;
      return { x: p.x - ax * k, y: p.y - ay * k, ancho: ancho * k, alto: alto * k };
    });
  }

  /** Hasta dónde se puede mover el mapa: la provincia, más lo que tapan los paneles; si no, el borde sur quedaría debajo de ellos. */
  private alcance(zoom: number): L.LatLngBounds {
    const provincia = L.latLngBounds(LIMITES_EL_ORO);
    const sur = this.mapa.project(provincia.getSouthEast(), zoom).add([96, this.margenAbajo]);
    const norte = this.mapa.project(provincia.getNorthWest(), zoom).subtract([this.margenIzquierdo, SOBRE_PUNTA]);
    return L.latLngBounds(this.mapa.unproject(sur, zoom), this.mapa.unproject(norte, zoom));
  }

  /** Vuela solo si el lienzo se ve y se permiten animaciones. */
  private volar(limites: L.LatLngBounds, opciones: L.FitBoundsOptions, segundos = 0.9): void {
    this.intacta = false;
    if (limites !== this.plana?.limites) {
      const [a, b] = [L.point(opciones.paddingTopLeft!), L.point(opciones.paddingBottomRight!)];
      this.mapa.options.maxBounds = this.alcance(Math.min(opciones.maxZoom ?? Infinity, this.mapa.getBoundsZoom(limites, false, a.add(b))));
    }
    if (this.animar && conMovimiento()) this.mapa.flyToBounds(limites, { ...opciones, duration: segundos, easeLinearity: 0.3 });
    else this.mapa.fitBounds(limites, { ...opciones, animate: false });
  }

  /** Corre el mapa unos píxeles, sin cambiar de zoom. */
  correr(x: number, y: number): void {
    if (!x && !y) return;
    this.mapa.options.maxBounds = this.alcance(this.mapa.getZoom());
    this.mapa.panBy([x, y], { animate: this.animar && conMovimiento(), duration: 0.34, easeLinearity: 0.4 });
  }

  encuadrarBarrios(id?: string): void {
    const caja = L.latLngBounds([]);
    for (const [cual, suya] of this.lugares) if (!id || cual === id) caja.extend(suya);
    if (!caja.isValid()) return;
    this.volar(caja, { paddingTopLeft: [this.margenIzquierdo, SOBRE_PUNTA], paddingBottomRight: [96, this.margenAbajo] });
  }

  irA(id: string): boolean {
    const m = this.marcadores.get(id);
    if (!m) return false;
    this.intacta = false;
    // Centrada en el hueco que dejan los paneles
    const zoom = Math.max(16, this.mapa.getZoom());
    const centro = this.mapa.unproject(this.mapa.project(m.getLatLng(), zoom).subtract([(this.margenIzquierdo - 96) / 2, -40]), zoom);
    if (this.animar && conMovimiento()) this.mapa.flyTo(centro, zoom, { duration: 0.9 });
    else this.mapa.setView(centro, zoom, { animate: false });
    this.elegir(id);
    return true;
  }

  /** El punto del que se viene (una alerta o una inspección), con su etiqueta. */
  enfocar(donde: L.LatLng, etiqueta: string): void {
    this.enfoque.clearLayers();
    const texto = document.createElement('div');
    texto.textContent = etiqueta;
    L.circleMarker(donde, { pane: 'resaltes', radius: 14, className: 'enfoque', interactive: false })
      .bindTooltip(texto, { permanent: true, direction: 'top', offset: [0, -14], className: 'distancia' })
      .addTo(this.enfoque);
    this.mapa.setView(donde, 17, { animate: false });
  }

  limpiarHerramienta(): void {
    this.resaltes.clearLayers();
  }

  radio(centro: L.LatLng, metros: number, viviendas: Cercano[]): void {
    this.limpiarHerramienta();
    const circulo = L.circle(centro, { pane: 'resaltes', radius: metros, className: 'radio', interactive: false })
      .addTo(this.resaltes);
    for (const v of viviendas) {
      L.circleMarker(posicion(v.ubicacion.coordinates), {
        pane: 'viviendas',
        radius: 4,
        className: 'vivienda-en-radio',
        interactive: false,
      }).addTo(this.resaltes);
    }
    this.mapa.closePopup();
    this.volar(circulo.getBounds(), { paddingTopLeft: [this.margenIzquierdo, SOBRE_PUNTA], paddingBottomRight: [96, this.margenAbajo] });
  }

  cercanas(desde: L.LatLng, ovitrampas: Cercano[], rotulo: (metros: number) => string): void {
    this.limpiarHerramienta();
    L.circleMarker(desde, { pane: 'resaltes', radius: 7, className: 'desde', interactive: false }).addTo(this.resaltes);
    for (const o of ovitrampas) {
      const hasta = posicion(o.ubicacion.coordinates);
      L.polyline([desde, hasta], { pane: 'resaltes', className: 'hacia-cercana', interactive: false })
        .bindTooltip(rotulo(o.distancia_m), { permanent: true, direction: 'center', className: 'distancia' })
        .addTo(this.resaltes);
    }
    this.mapa.closePopup();
    const limites = L.latLngBounds([desde, ...ovitrampas.map((o) => posicion(o.ubicacion.coordinates))]);
    this.volar(limites, { paddingTopLeft: [this.margenIzquierdo, SOBRE_PUNTA], paddingBottomRight: [96, this.margenAbajo], maxZoom: 17 });
  }

  destruir(): void {
    // Una animación de zoom puede terminar después: sin esto, avisaría a un mapa ya desmontado
    this.vigia?.disconnect();
    this.mapa.stop();
    this.mapa.off('zoomend moveend move resize mousemove mouseout');
    this.mapa.remove();
  }
}
