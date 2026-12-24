/** Relieve y cantones de El Oro: lectura de los archivos de public/relieve y cálculos sobre ellos. */
export type Punto = [number, number];

export interface MedidasRelieve {
  oeste: number;
  sur: number;
  este: number;
  norte: number;
  ancho: number;
  alto: number;
  pasoM: number;
  maximoM: number;
}

export interface CantonGeo {
  id: string;
  nombre: string;
  /** Polígonos → anillos → [longitud, latitud]. */
  poligonos: Punto[][][];
}

export interface Territorio {
  relieve: MedidasRelieve;
  atribucion: { relieve: string; cantones: string };
  cantones: CantonGeo[];
}

/** Lo que hay que citar mientras se ve el relieve; el texto completo está en cantones.json. */
export const ATRIBUCION = 'Relieve: Copernicus DEM (DLR, Airbus, ESA). Límites: Ministerio de Gobierno (CONALI), CC BY 4.0, simplificados.';

/** Deshace el formato de scripts/relieve/recortar.py: bytes bajos, bytes altos y diferencias por fila. */
export function descifrar(planos: Uint8Array, { ancho, alto, pasoM }: Pick<MedidasRelieve, 'ancho' | 'alto' | 'pasoM'>): Float32Array {
  const n = ancho * alto;
  if (planos.length !== n * 2) throw new Error('El relieve no tiene el tamaño esperado');
  const metros = new Float32Array(n);
  for (let fila = 0, i = 0; fila < alto; fila++) {
    let valor = 0;
    for (let c = 0; c < ancho; c++, i++) {
      valor += ((planos[i] | (planos[n + i] << 8)) << 16) >> 16;
      metros[i] = valor * pasoM;
    }
  }
  return metros;
}

/** Altura en metros por interpolación; fuera del recorte, null. */
export function alturaEn(metros: Float32Array, m: MedidasRelieve, [lng, lat]: Punto): number | null {
  const x = ((lng - m.oeste) / (m.este - m.oeste)) * m.ancho - 0.5;
  const y = ((m.norte - lat) / (m.norte - m.sur)) * m.alto - 0.5;
  if (x < 0 || y < 0 || x > m.ancho - 1 || y > m.alto - 1) return null;
  const [c, f] = [Math.min(m.ancho - 2, Math.floor(x)), Math.min(m.alto - 2, Math.floor(y))];
  const [dx, dy] = [x - c, y - f];
  const v = (cc: number, ff: number) => metros[ff * m.ancho + cc];
  return (v(c, f) * (1 - dx) + v(c + 1, f) * dx) * (1 - dy) + (v(c, f + 1) * (1 - dx) + v(c + 1, f + 1) * dx) * dy;
}

const enAnillo = (anillo: Punto[], [x, y]: Punto) => {
  let dentro = false;
  for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
    const [xi, yi] = anillo[i];
    const [xj, yj] = anillo[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) dentro = !dentro;
  }
  return dentro;
};

/** Posición (desde 0) del cantón que contiene el punto, o -1. */
export const cantonEn = (cantones: CantonGeo[], p: Punto): number =>
  cantones.findIndex((c) => c.poligonos.some((anillos) => anillos.reduce((dentro, a) => dentro !== enAnillo(a, p), false)));

/** Rectángulo [oeste, sur, este, norte] de un cantón. */
export function limites(c: CantonGeo): [number, number, number, number] {
  const puntos = c.poligonos.flatMap((p) => p[0]);
  const [xs, ys] = [puntos.map((p) => p[0]), puntos.map((p) => p[1])];
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}

/** Distancia de un punto al borde más cercano, en grados. */
function holgura(anillos: Punto[][], [x, y]: Punto): number {
  let menor = Infinity;
  for (const a of anillos) {
    for (let i = 1; i < a.length; i++) {
      const [[x1, y1], [x2, y2]] = [a[i - 1], a[i]];
      const [dx, dy] = [x2 - x1, y2 - y1];
      const t = Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / (dx * dx + dy * dy || 1)));
      menor = Math.min(menor, (x - x1 - t * dx) ** 2 + (y - y1 - t * dy) ** 2);
    }
  }
  return Math.sqrt(menor);
}

const REJILLA = 22;
/**
 * Sitios donde puede ir el nombre de un cantón: lejos del borde y separados entre sí, del mejor al
 * peor. Al estar dentro, el nombre queda sobre su cantón se mire desde donde se mire.
 */
export function puntosDentro(c: CantonGeo, cuantos = 7): Punto[] {
  const [o, s, e, n] = limites(c);
  const anillos = c.poligonos.flat();
  const sitios: { p: Punto; holgura: number }[] = [];
  for (let i = 0; i < REJILLA; i++) {
    for (let j = 0; j < REJILLA; j++) {
      const p: Punto = [o + ((i + 0.5) / REJILLA) * (e - o), s + ((j + 0.5) / REJILLA) * (n - s)];
      if (cantonEn([c], p) === 0) sitios.push({ p, holgura: holgura(anillos, p) });
    }
  }
  const elegidos: Punto[] = [];
  const mejor = Math.max(0, ...sitios.map((x) => x.holgura));
  const nota = ({ p, holgura: h }: { p: Punto; holgura: number }) =>
    h < mejor * 0.35 ? -1 : Math.min(h, ...elegidos.map((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) * 0.6));
  while (elegidos.length < cuantos && sitios.length) {
    const sitio = sitios.reduce((a, b) => (nota(b) > nota(a) ? b : a));
    if (nota(sitio) <= 0) break;
    elegidos.push(sitio.p);
  }
  return elegidos;
}

/** Trazado SVG de un cantón, con el norte arriba, en unidades de 100 por grado. */
export const trazado = (c: CantonGeo, m: MedidasRelieve): string =>
  c.poligonos
    .flatMap((p) => p.map((a) => `M${a.map(([x, y]) => `${((x - m.oeste) * 100).toFixed(1)} ${((m.norte - y) * 100).toFixed(1)}`).join('L')}Z`))
    .join('');

async function traer(ruta: string): Promise<Response> {
  const r = await fetch(ruta);
  if (!r.ok) throw new Error(`${ruta}: ${r.status}`);
  return r;
}

let territorio: Promise<Territorio> | undefined;
/** Cantones y medidas; se pide una sola vez por visita. */
export const cargarTerritorio = (): Promise<Territorio> =>
  (territorio ??= traer('relieve/cantones.json')
    .then((r) => r.json() as Promise<Territorio>)
    .catch((e) => {
      territorio = undefined;
      throw e;
    }));

let alturas: Promise<Float32Array> | undefined;
export const cargarAlturas = (): Promise<Float32Array> =>
  (alturas ??= Promise.all([traer('relieve/alturas.bin'), cargarTerritorio()])
    .then(async ([r, t]) => {
      const abierto = r.body!.pipeThrough(new DecompressionStream('gzip'));
      return descifrar(new Uint8Array(await new Response(abierto).arrayBuffer()), t.relieve);
    })
    .catch((e) => {
      alturas = undefined;
      throw e;
    }));
