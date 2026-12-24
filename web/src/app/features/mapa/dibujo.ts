/** Todo lo que toca Leaflet: paneles, teselas y capas del mapa. */
import L from 'leaflet';
import { LIMITES_EL_ORO } from '../../core/cantones';
import { quitarSufijoSimulado } from '../../core/simulado';
import { Proveedor, Teselas } from '../../core/config';
import { Clase, claseDe } from './coropleta';
import { conMovimiento } from '../../core/movimiento';
import { codigoCorto } from './periodo';
import { Umbrales, simbolo } from './simbologia';
import type { Contorno } from '../../core/parroquias';
import { Punto, puntosDentro, type Territorio } from '../../relieve/datos-relieve';
import type { TinteCanton } from '../../relieve/escena';
import type { Caja } from '../../relieve/rotulos';
import { ProvinciaPlana } from './provincia-plana';
import { Capa, Cercano, Densidad, Elemento, Geobase } from './tipos';

/** Desde este zoom se dibujan las viviendas: antes tapan lo importante. */
export const ZOOM_VIVIENDAS = 16;
/** Fallos de teselas seguidos antes de pasar al proveedor de respaldo. */
const FALLOS_TOLERADOS = 4;

/** Píxeles por debajo de los que dos cifras se pisan. */
const SEPARACION = 28;

/** De abajo arriba: los nombres de barrio nunca tapan focos ni ovitrampas. */
const PANELES = { cantones: 405, parroquias: 407, barrios: 410, resaltes: 420, viviendas: 430, nombres: 450, ovitrampas: 610, focos: 620 };

/** Solo para viviendas: ovitrampas y barrios abren su ficha. Con textContent, nunca como HTML. */
export function popup({ id, properties: p }: Elemento, barrios: Map<string, string>): HTMLElement {
  const caja = document.createElement('div');
  caja.appendChild(document.createElement('strong')).textContent = `Vivienda ${id}`;
  if (p.barrio_id) caja.appendChild(document.createElement('div')).textContent = quitarSufijoSimulado(barrios.get(p.barrio_id) ?? p.barrio_id);
  return caja;
}

/** El marcador de un foco: una punta sobre el lugar y dentro, los huevos. */
const MARCADOR = '<svg viewBox="0 0 32 40" aria-hidden="true"><path d="M16 39C13.5 34 3 24.500 3 15.500a13 13 0 1 1 26 0C29 24.500 18.500 34 16 39z"/></svg>';

/** Dónde probar un nombre respecto a su barrio: de 0 a 1 es dentro; primero arriba. */
const PASOS_SITIO = [0.04, 0.27, 0.5, 0.73, 0.96];
const SITIOS = [...PASOS_SITIO, -0.12, 1.12].flatMap((y) => PASOS_SITIO.map((x) => [x, y] as const));

function dentroDe(p: L.Point, borde: L.Point[]): boolean {
  let dentro = false;
  borde.forEach((a, i) => {
    const b = borde.at(i - 1)!;
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) dentro = !dentro;
  });
  return dentro;
}

const posicion = ([lng, lat]: [number, number]) => L.latLng(lat, lng);

export const poligonosDe = ({ geometry: g }: Contorno): Punto[][][] => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);

export interface Acciones {
  barrio(id: string): void;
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
  private readonly grupos: Record<Capa, L.FeatureGroup>;
  private readonly resaltes = L.layerGroup();
  private readonly enfoque = L.layerGroup();
  private readonly poligonos = new Map<string, L.Polygon>();
  private readonly rotulos = new Map<string, L.Tooltip>();
  private readonly nombres = new Map<string, string>();
  private readonly marcadores = new Map<string, L.Marker>();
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
      barrios: L.featureGroup(),
      focos: L.featureGroup(),
      ovitrampas: L.featureGroup(),
      viviendas: L.featureGroup(),
    };
    this.resaltes.addTo(this.mapa);
    this.enfoque.addTo(this.mapa);
    this.mapa.on('click', (e: L.LeafletMouseEvent) => this.acciones.mapa(e.latlng));
    this.mapa.on('mousemove', (e: L.LeafletMouseEvent) => this.acciones.mover(e.latlng));
    this.mapa.on('mouseout', () => this.acciones.mover(null));
    this.mapa.on('move zoomend resize', () => vista.movida());
    for (const gesto of ['mousedown', 'touchstart', 'wheel', 'keydown']) contenedor.addEventListener(gesto, () => (this.intacta = false), { capture: true, passive: true });
    this.mapa.on('zoomend', () => {
      this.mapa.options.maxBounds = this.mapa.getZoom() < 11 && this.plana ? holgados(this.mapa.getSize().x) : L.latLngBounds(LIMITES_EL_ORO);
      if (!this.oculto) {
        this.mostrar(this.visibles);
        this.rotular();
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
   * manda igual una imagen («necesitas una cuenta») y Leaflet la da por buena: por eso se mira
   * también el estado de la respuesta.
   */
  fondo(oscuro: boolean, alFallar: () => void): void {
    this.vigia?.disconnect();
    const poner = ({ url, atribucion }: Proveedor) => {
      this.base?.remove();
      return (this.base = L.tileLayer(url, {
        attribution: atribucion,
        maxZoom: this.teselas.maxZoom,
        updateWhenIdle: true,
        keepBuffer: 1,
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
    poner(principal)
      .on('tileload', () => (fallos = 0))
      .on('tileerror', () => {
        if (++fallos >= FALLOS_TOLERADOS) caer();
      });
  }

  /** Barrios y viviendas: no cambian con la semana. */
  datos(g: Geobase): void {
    this.grupos.barrios.clearLayers();
    this.grupos.viviendas.clearLayers();
    this.poligonos.clear();
    this.rotulos.clear();
    const de = (capa: Capa) => g.features.filter((f) => f.properties.capa === capa);
    this.barrios = new Map(de('barrios').map((f) => [f.id, f.properties.nombre ?? f.id]));

    for (const f of de('barrios')) {
      const anillo = (f.geometry.coordinates[0] as [number, number][]).map(posicion);
      const p = L.polygon(anillo, { pane: 'barrios', className: 'barrio' })
        .on('click', () => this.acciones.barrio(f.id))
        .addTo(this.grupos.barrios);
      this.poligonos.set(f.id, p);
    }
    for (const f of de('viviendas')) {
      L.circleMarker(posicion(f.geometry.coordinates), { pane: 'viviendas', radius: 4, className: 'vivienda' })
        .bindPopup(() => popup(f, this.barrios))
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
        const nombre = `${corto === trampa || !barrio ? `Ovitrampa ${trampa}` : `${quitarSufijoSimulado(barrio)}, ${corto}`}: ${s.titulo}`;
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
    this.rotular();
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
    for (const [capa, grupo] of Object.entries(this.grupos) as [Capa, L.FeatureGroup][]) {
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

  /** Pinta cada barrio según su valor y le escribe el nombre; la cifra está en su ficha. */
  colorear(densidad: Densidad[], metrica: keyof Densidad, escala: Clase[]): void {
    for (const [id, poligono] of this.poligonos) {
      const fila = densidad.find((d) => d.barrio_id === id);
      const valor = Number(fila?.[metrica] ?? 0);
      const clase = `coro-${claseDe(valor, escala)}`;
      const trazo = poligono.getElement();
      trazo?.classList.remove('coro-0', 'coro-1', 'coro-2', 'coro-3');
      trazo?.classList.add(clase);
      // Se guarda para cuando Leaflet vuelva a crear el trazo al reaparecer la capa
      poligono.options.className = `barrio ${clase}`;
      const nombre = quitarSufijoSimulado(fila?.nombre ?? this.barrios.get(id) ?? id);
      const etiqueta = document.createElement('span');
      etiqueta.textContent = nombre;
      const anterior = this.rotulos.get(id);
      if (anterior) this.grupos.barrios.removeLayer(anterior);
      this.rotulos.set(
        id,
        L.tooltip({ pane: 'nombres', permanent: true, className: 'nombre-barrio' })
          .setLatLng(poligono.getBounds().getCenter())
          .setContent(etiqueta),
      );
      this.nombres.set(id, nombre);
    }
    this.rotular();
  }

  /** Pone cada nombre dentro de su barrio, en la esquina donde tapa menos puntos y otros nombres. */
  private rotular(): void {
    // Lo que ocupa cada marcador, no solo su punto: la punta de un foco sube desde el lugar
    const puntos = [...this.marcadores.values()].map((m) => {
      const { iconSize, iconAnchor } = m.options.icon!.options;
      const esquina = this.mapa.latLngToContainerPoint(m.getLatLng()).subtract(iconAnchor as L.PointExpression);
      return L.bounds(esquina.subtract([3, 3]), esquina.add(iconSize as L.PointExpression).add([3, 3]));
    });
    const puestos: L.Bounds[] = [];
    for (const [id, rotulo] of this.rotulos) {
      const poligono = this.poligonos.get(id);
      if (!poligono) continue;
      const borde = (poligono.getLatLngs()[0] as L.LatLng[]).map((p) => this.mapa.latLngToContainerPoint(p));
      const b = L.bounds(borde);
      // Caja aproximada del rótulo, en píxeles
      const [ancho, alto] = [(this.nombres.get(id)?.length ?? 0) * 7.8 + 18, 26];
      const [libreX, libreY] = [Math.max(0, b.getSize().x - ancho), Math.max(0, b.getSize().y - alto)];
      const opciones = SITIOS.map(([x, y], orden) => {
        const esquina = b.min!.add(L.point(libreX * x, libreY * y));
        const caja = L.bounds(esquina, esquina.add(L.point(ancho, alto)));
        const fuera = [caja.min!, caja.max!, caja.getTopRight(), caja.getBottomLeft()].filter((p) => !dentroDe(p, borde)).length;
        const choques = puntos.filter((p) => caja.overlaps(p)).length;
        return { caja, coste: choques * 5 + fuera * 2 + puestos.filter((o) => caja.overlaps(o)).length * 12 + orden * 0.02 };
      });
      const mejor = opciones.reduce((a, o) => (o.coste < a.coste ? o : a));
      puestos.push(mejor.caja);
      // Hay que sacarlo del grupo: quitarlo solo del mapa impide volver a añadirlo
      this.grupos.barrios.removeLayer(rotulo);
      rotulo.options.direction = 'center';
      rotulo.setLatLng(this.mapa.containerPointToLatLng(mejor.caja.getCenter())).addTo(this.grupos.barrios);
    }
  }

  encuadrar(centro: [number, number], zoom: number): void {
    this.intacta = false;
    this.mapa.setView(centro, zoom, { animate: false });
  }

  // ---- Parroquias ----
  private limitesParroquias?: L.LayerGroup;
  private creditoParroquias = '';
  /** Contornos oficiales con línea continua y urbanos con línea discontinua; el nombre se ve de lejos, antes que el de los barrios. */
  parroquias(contornos: Contorno[], elegida: string | null, credito: string): void {
    this.limitesParroquias?.remove();
    if (this.creditoParroquias) this.mapa.attributionControl?.removeAttribution(this.creditoParroquias);
    this.creditoParroquias = contornos.length ? credito : '';
    if (!contornos.length) return;
    this.mapa.attributionControl?.addAttribution(credito);
    const conUrbanas = contornos.some((c) => c.properties.capa === 'urbana');
    this.limitesParroquias = L.layerGroup().addTo(this.mapa);
    // La elegida, al final: su trazo queda por encima del de sus vecinas
    for (const c of [...contornos].sort((a, b) => Number(a.id === elegida) - Number(b.id === elegida))) {
      const { capa, etiqueta, nombre } = c.properties;
      const clase = `parroquia ${capa}${c.id === elegida ? ' actual' : ''}`;
      L.geoJSON(c as never, { pane: 'parroquias', interactive: false, style: { className: clase } } as L.GeoJSONOptions).addTo(this.limitesParroquias);
      // La cabecera ya lleva dentro los nombres de sus urbanas
      if (conUrbanas && capa === 'oficial' && etiqueta.endsWith('(cabecera)')) continue;
      const [sitio] = puntosDentro({ id: c.id, nombre, poligonos: poligonosDe(c) }, 1);
      if (!sitio) continue;
      const rotulo = document.createElement('span');
      rotulo.textContent = nombre;
      L.tooltip({ pane: 'nombres', permanent: true, direction: 'center', className: 'nombre-parroquia' }).setLatLng(posicion(sitio)).setContent(rotulo).addTo(this.limitesParroquias);
    }
  }

  encuadrarParroquia(c: Contorno): void {
    const limites = L.geoJSON(c as never).getBounds();
    if (limites.isValid()) this.volar(limites, { paddingTopLeft: [this.margenIzquierdo, 72], paddingBottomRight: [96, this.margenAbajo] });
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

  /** Vuela solo si el lienzo se ve y se permiten animaciones. */
  private volar(limites: L.LatLngBounds, opciones: L.FitBoundsOptions, segundos = 0.9): void {
    this.intacta = false;
    if (this.animar && conMovimiento()) this.mapa.flyToBounds(limites, { ...opciones, duration: segundos, easeLinearity: 0.3 });
    else this.mapa.fitBounds(limites, { ...opciones, animate: false });
  }

  /** Corre el mapa unos píxeles, sin cambiar de zoom. */
  correr(x: number, y: number): void {
    if (!x && !y) return;
    this.mapa.panBy([x, y], { animate: this.animar && conMovimiento(), duration: 0.34, easeLinearity: 0.4 });
  }

  encuadrarBarrios(id?: string): void {
    const destino = id ? this.poligonos.get(id) : this.grupos.barrios;
    const limites = destino?.getBounds();
    if (!limites?.isValid()) return;
    this.volar(limites, { paddingTopLeft: [this.margenIzquierdo, 72], paddingBottomRight: [96, this.margenAbajo] });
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
    this.volar(circulo.getBounds(), { paddingTopLeft: [this.margenIzquierdo, 72], paddingBottomRight: [96, this.margenAbajo] });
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
    this.volar(limites, { paddingTopLeft: [this.margenIzquierdo, 72], paddingBottomRight: [96, this.margenAbajo], maxZoom: 17 });
  }

  destruir(): void {
    // Una animación de zoom puede terminar después: sin esto, avisaría a un mapa ya desmontado
    this.vigia?.disconnect();
    this.mapa.stop();
    this.mapa.off('zoomend moveend move resize mousemove mouseout');
    this.mapa.remove();
  }
}
