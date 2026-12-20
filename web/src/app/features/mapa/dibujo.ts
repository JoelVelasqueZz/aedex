/** Todo lo que toca Leaflet: paneles, teselas y capas del mapa. */
import L from 'leaflet';
import { LIMITES_EL_ORO } from '../../core/cantones';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
import { Proveedor, Teselas } from '../../core/config';
import { Clase, claseDe, formatear } from './coropleta';
import { Umbrales, simbolo } from './simbologia';
import { Capa, Cercano, Densidad, Elemento, Geobase } from './tipos';

/** Desde este zoom se dibujan las viviendas: antes tapan lo importante. */
export const ZOOM_VIVIENDAS = 16;
/** Fallos de teselas seguidos antes de pasar al proveedor de respaldo. */
const FALLOS_TOLERADOS = 4;

/** De abajo arriba: los nombres de barrio nunca tapan focos ni ovitrampas. */
const PANELES = { barrios: 410, resaltes: 420, viviendas: 430, nombres: 450, ovitrampas: 610, focos: 620 };

const fecha = new Intl.DateTimeFormat('es-EC', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'America/Guayaquil',
});

/** Se construye con textContent: los datos del servidor nunca se interpretan como HTML. */
export function popup({ id, properties: p }: Elemento, barrios: Map<string, string>, simulado: Simulado): HTMLElement {
  const titulo = {
    barrios: simulado.nombre(p.nombre ?? id),
    viviendas: `Vivienda ${id}`,
    ovitrampas: `Ovitrampa ${id}`,
    focos: `Foco ${id}`,
  }[p.capa];
  const lineas = [
    p.barrio_id && `Barrio: ${simulado.nombre(barrios.get(p.barrio_id) ?? p.barrio_id)}`,
    p.capa === 'ovitrampas' && (p.focos ? `Focos: ${p.focos}, con ${p.huevos} huevos` : 'Sin focos en el periodo'),
    p.capa === 'focos' && `${p.huevos} huevos`,
    p.ovitrampa_id && `Ovitrampa: ${p.ovitrampa_id}`,
    p.fecha && `Fecha: ${fecha.format(new Date(p.fecha))}`,
  ];
  const caja = document.createElement('div');
  const poner = (etiqueta: string, texto: string, clase = '') => {
    const e = caja.appendChild(document.createElement(etiqueta));
    e.textContent = texto;
    e.className = clase;
  };
  poner('strong', titulo);
  for (const linea of lineas) if (linea) poner('div', linea);
  // Un origen que no sea simulado se enseña siempre
  if (simulado.visible() || p.source !== 'SIMULADO') poner('span', p.source, 'simulado');
  return caja;
}

const posicion = ([lng, lat]: [number, number]) => L.latLng(lat, lng);

export interface Acciones {
  barrio(id: string): void;
  punto(elemento: Elemento, posicion: L.LatLng): void;
  mapa(posicion: L.LatLng): void;
}

/** Lo que el mapa va contando: zoom, centro o cursor, y la escala en pantalla. */
export interface Vista {
  zoom(nivel: number): void;
  posicion(p: L.LatLng): void;
  escala(metros: number, pixeles: number): void;
}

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
  private base?: L.TileLayer;
  private readonly grupos: Record<Capa, L.FeatureGroup>;
  private readonly resaltes = L.layerGroup();
  private readonly enfoque = L.layerGroup();
  private readonly poligonos = new Map<string, L.Polygon>();
  private readonly rotulos = new Map<string, L.Tooltip>();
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
    private readonly simulado: Simulado,
  ) {
    this.mapa = L.map(contenedor, {
      center: centro,
      zoom,
      minZoom: 10,
      maxZoom: teselas.maxZoom,
      maxBounds: LIMITES_EL_ORO,
      // Medios niveles: los barrios encuadran más de cerca
      zoomSnap: 0.5,
      zoomDelta: 0.5,
      zoomControl: false,
    });
    // Abajo a la derecha: arriba están el riel y el panel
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
    this.mapa.on('zoomend', () => {
      if (!this.oculto) {
        this.mostrar(this.visibles);
        this.rotular();
      }
      vista.zoom(this.mapa.getZoom());
    });
    const medir = () => {
      const y = this.mapa.getSize().y / 2;
      const metros = this.mapa.distance(this.mapa.containerPointToLatLng([0, y]), this.mapa.containerPointToLatLng([100, y]));
      if (metros > 0) vista.escala(redondear(metros), Math.round((100 * redondear(metros)) / metros));
    };
    this.mapa.on('mousemove', (e: L.LeafletMouseEvent) => vista.posicion(e.latlng));
    // En pantallas táctiles no hay cursor: se muestra el centro
    this.mapa.on('moveend', () => {
      vista.posicion(this.mapa.getCenter());
      medir();
    });
    vista.zoom(zoom);
    vista.posicion(this.mapa.getCenter());
    medir();
  }

  /** Solo las teselas visibles, sin precarga. Si el proveedor falla, pasa al de respaldo. */
  fondo(oscuro: boolean, alFallar: () => void): void {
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
    poner(oscuro ? this.teselas.oscuro : this.teselas.claro)
      .on('tileload', () => (fallos = 0))
      .on('tileerror', () => {
        if (++fallos !== FALLOS_TOLERADOS) return;
        poner(this.teselas.respaldo);
        alFallar();
      });
  }

  datos(g: Geobase, umbrales: Umbrales | null): void {
    Object.values(this.grupos).forEach((x) => x.clearLayers());
    this.poligonos.clear();
    this.rotulos.clear();
    this.marcadores.clear();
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
        .bindPopup(() => popup(f, this.barrios, this.simulado))
        .addTo(this.grupos.viviendas);
    }
    for (const capa of ['ovitrampas', 'focos'] as const) {
      for (const f of de(capa)) {
        const s = simbolo(capa, f.properties.huevos ?? 0, umbrales);
        const nombre = `${capa === 'focos' ? 'Foco' : 'Ovitrampa'} ${f.id}: ${s.titulo}`;
        const m = L.marker(posicion(f.geometry.coordinates), {
          pane: capa,
          title: nombre,
          alt: nombre,
          keyboard: true,
          icon: L.divIcon({ className: s.clase, iconSize: [s.tamano, s.tamano] }),
        });
        m.bindPopup(() => popup(f, this.barrios, this.simulado));
        m.on('click', () => this.acciones.punto(f, m.getLatLng()));
        m.addTo(this.grupos[capa]);
        this.marcadores.set(f.id, m);
      }
    }
    this.mostrar(this.visibles);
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

  /** Pinta cada barrio según su valor y le escribe nombre y cifra (no depende solo del color). */
  colorear(densidad: Densidad[], metrica: keyof Densidad, escala: Clase[], unidad: string): void {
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
      const etiqueta = document.createElement('div');
      etiqueta.appendChild(document.createElement('strong')).textContent = nombre;
      etiqueta.appendChild(document.createElement('div')).textContent = `${formatear(valor)} ${unidad}`;
      const anterior = this.rotulos.get(id);
      if (anterior) this.grupos.barrios.removeLayer(anterior);
      this.rotulos.set(
        id,
        L.tooltip({ pane: 'nombres', permanent: true, className: 'nombre-barrio' })
          .setLatLng(poligono.getBounds().getCenter())
          .setContent(etiqueta),
      );
    }
    this.rotular();
  }

  /** Pone cada nombre en el lado de su barrio donde tapa menos puntos y otros nombres. */
  private rotular(): void {
    const puntos = [...this.marcadores.values()].map((m) => this.mapa.latLngToContainerPoint(m.getLatLng()));
    const puestos: L.Bounds[] = [];
    // Caja aproximada del rótulo, en píxeles, respecto a su punto de anclaje
    const [ancho, alto] = [96, 34];
    const lados = {
      top: [-ancho / 2, -alto] as [number, number],
      bottom: [-ancho / 2, 0] as [number, number],
      left: [-ancho, -alto / 2] as [number, number],
      right: [0, -alto / 2] as [number, number],
    };
    for (const [id, rotulo] of this.rotulos) {
      const poligono = this.poligonos.get(id);
      if (!poligono) continue;
      const b = poligono.getBounds();
      const c = b.getCenter();
      const anclas = {
        top: L.latLng(b.getNorth(), c.lng),
        bottom: L.latLng(b.getSouth(), c.lng),
        left: L.latLng(c.lat, b.getWest()),
        right: L.latLng(c.lat, b.getEast()),
      };
      const opciones = (Object.keys(lados) as (keyof typeof lados)[]).map((lado) => {
        const esquina = this.mapa.latLngToContainerPoint(anclas[lado]).add(L.point(...lados[lado]));
        const caja = L.bounds(esquina, esquina.add(L.point(ancho, alto)));
        const choques = puntos.filter((p) => caja.contains(p)).length + puestos.filter((o) => caja.overlaps(o)).length;
        return { lado, caja, choques };
      });
      // En empate gana el primero: arriba, que es donde se espera un nombre
      const mejor = opciones.reduce((a, o) => (o.choques < a.choques ? o : a));
      puestos.push(mejor.caja);
      // Hay que sacarlo del grupo: quitarlo solo del mapa impide volver a añadirlo
      this.grupos.barrios.removeLayer(rotulo);
      rotulo.options.direction = mejor.lado;
      rotulo.setLatLng(anclas[mejor.lado]).addTo(this.grupos.barrios);
    }
  }

  encuadrar(centro: [number, number], zoom: number): void {
    this.mapa.setView(centro, zoom, { animate: false });
  }

  encuadrarBarrios(id?: string): void {
    const destino = id ? this.poligonos.get(id) : this.grupos.barrios;
    const limites = destino?.getBounds();
    if (!limites?.isValid()) return;
    this.mapa.fitBounds(limites, { paddingTopLeft: [this.margenIzquierdo, 88], paddingBottomRight: [72, 112], animate: false });
  }

  irA(id: string): boolean {
    const m = this.marcadores.get(id);
    if (!m) return false;
    this.mapa.setView(m.getLatLng(), 17, { animate: false });
    m.openPopup();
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
    this.mapa.fitBounds(circulo.getBounds(), { padding: [32, 32], animate: false });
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
    this.mapa.fitBounds(limites, { padding: [40, 40], maxZoom: 17, animate: false });
  }

  destruir(): void {
    // Una animación de zoom puede terminar después: sin esto, avisaría a un mapa ya desmontado
    this.mapa.off('zoomend moveend');
    this.mapa.remove();
  }
}
