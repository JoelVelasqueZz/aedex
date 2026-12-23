/** Los 14 cantones sobre el mapa de calles: el mismo color y el mismo relieve que en 3D, sin tarjeta gráfica. */
import L from 'leaflet';
import { ATRIBUCION, Territorio, limites, trazado } from '../../relieve/datos-relieve';
import type { TinteCanton } from '../../relieve/escena';

const SVG = 'http://www.w3.org/2000/svg';
const nodo = (nombre: string, atributos: Record<string, string | number>, ...hijos: Element[]) => {
  const e = document.createElementNS(SVG, nombre);
  for (const [k, v] of Object.entries(atributos)) e.setAttribute(k, String(v));
  e.append(...hijos);
  return e;
};

/** Leaflet separa los créditos con comas: sin el punto final. */
const CREDITO = ATRIBUCION.replace(/\.$/, '');

export class ProvinciaPlana {
  /** La provincia, sin el mar ni los vecinos del recorte. */
  readonly limites: L.LatLngBounds;
  private readonly capa: L.SVGOverlay;
  private readonly piezas = new Map<string, Element>();
  private readonly tramas = new Map<string, Element>();
  private visible = false;

  constructor(private readonly mapa: L.Map, { relieve: m, cantones }: Territorio) {
    const cajas = cantones.map(limites);
    this.limites = L.latLngBounds(cajas.flatMap(([o, s, e, n]): [number, number][] => [[s, o], [n, e]]));
    const [ancho, alto] = [(m.este - m.oeste) * 100, (m.norte - m.sur) * 100];
    const formas = cantones.map((c) => ({ id: c.id, d: trazado(c, m) }));
    const todo = formas.map((f) => f.d).join('');
    const raya = { width: 3, height: 3, patternUnits: 'userSpaceOnUse' };
    const pieza = (mapa: Map<string, Element>, id: string, d: string, clase: string) => {
      const p = nodo('path', { d, class: clase, 'data-id': id });
      mapa.set(id, p);
      return p;
    };
    const svg = nodo('svg', { viewBox: `0 0 ${ancho} ${alto}`, preserveAspectRatio: 'none', 'aria-hidden': 'true', class: 'territorio' },
      nodo('defs', {},
        nodo('pattern', { id: 'trama-plana', patternTransform: 'rotate(45)', ...raya }, nodo('rect', { class: 'raya', width: 1, height: 3 })),
        nodo('clipPath', { id: 'recorte-oro' }, nodo('path', { d: todo })),
      ),
      nodo('g', { class: 'colores' }, ...formas.map((f) => pieza(this.piezas, f.id, f.d, 'canton'))),
      nodo('image', { class: 'sombreado', href: 'relieve/sombra.webp', width: ancho, height: alto, preserveAspectRatio: 'none', 'clip-path': 'url(#recorte-oro)' }),
      // El relieve borraría la trama: donde no hay datos se pone encima
      nodo('g', {}, ...formas.map((f) => pieza(this.tramas, f.id, f.d, 'trama'))),
    ) as SVGSVGElement;
    this.capa = L.svgOverlay(svg, [[m.sur, m.oeste], [m.norte, m.este]], { pane: 'cantones', interactive: false });
  }

  tenir(tintes: TinteCanton[]): void {
    for (const t of tintes) {
      this.piezas.get(t.id)?.setAttribute('class', `canton ${t.color}${t.guia ? ' guia' : ''}`);
      this.tramas.get(t.id)?.setAttribute('class', t.sinDatos ? 'trama sin-datos' : 'trama');
      // El contorno de la guía va por encima del de sus vecinos
      if (t.guia) this.piezas.get(t.id)?.parentElement?.append(this.piezas.get(t.id)!);
    }
  }

  senalar(id: string | null): void {
    for (const [i, p] of this.piezas) p.classList.toggle('encima', i === id);
  }

  mostrar(ver: boolean): void {
    if (ver === this.visible) return;
    this.visible = ver;
    if (ver) {
      this.capa.addTo(this.mapa);
      this.mapa.attributionControl?.addAttribution(CREDITO);
    } else {
      this.capa.remove();
      this.mapa.attributionControl?.removeAttribution(CREDITO);
    }
  }
}
