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

export type Marco = [oeste: number, sur: number, este: number, norte: number];

/** Número de la forma (desde 1; 0, ninguna) en cada celda del marco, por filas desde el norte. La última va encima. */
export function numerar(formas: { poligonos: Punto[][][] }[], [o, s, e, n]: Marco, w: number, h: number): Uint8Array {
  const datos = new Uint8Array(w * h);
  formas.forEach((forma, i) => {
    for (const anillos of forma.poligonos) {
      for (let f = 0; f < h; f++) {
        const lat = n - ((f + 0.5) / h) * (n - s);
        const cortes: number[] = [];
        for (const a of anillos) {
          for (let k = 0, j = a.length - 1; k < a.length; j = k++) {
            if (a[k][1] > lat !== a[j][1] > lat) cortes.push(a[k][0] + ((lat - a[k][1]) / (a[j][1] - a[k][1])) * (a[j][0] - a[k][0]));
          }
        }
        cortes.sort((x, y) => x - y);
        for (let k = 0; k + 1 < cortes.length; k += 2) {
          const [desde, hasta] = [cortes[k], cortes[k + 1]].map((x) => Math.min(w, Math.max(0, Math.round(((x - o) / (e - o)) * w))));
          datos.fill(i + 1, f * w + desde, f * w + hasta);
        }
      }
    }
  });
  return datos;
}

export const juntar = (cajas: Marco[]): Marco => [
  Math.min(...cajas.map((c) => c[0])), Math.min(...cajas.map((c) => c[1])), Math.max(...cajas.map((c) => c[2])), Math.max(...cajas.map((c) => c[3])),
];

/** Cuántos tonos hay para distinguir zonas (`--zona-N` en tokens.css). */
export const TONOS = 5;
const CUADRICULA = 220;
/** Los 12 de las parroquias, seguidos por parecido: del verde al oliva, y vuelta a empezar. */
const RUEDA = [7, 0, 6, 11, 2, 9, 1, 8, 3, 5, 10, 4];
const lejania = (a: number, b: number) => {
  const d = Math.abs(RUEDA.indexOf(a) - RUEDA.indexOf(b));
  return Math.min(d, RUEDA.length - d);
};
/** Quién linda con quién. Se mira en una cuadrícula: da igual que dos fuentes no compartan los mismos vértices. */
function vecindad(formas: CantonGeo[]): { celdas: Uint8Array; vecinas: Set<number>[] } {
  const n = CUADRICULA;
  const celdas = numerar(formas, juntar(formas.map(limites)), n, n);
  const vecinas = formas.map(() => new Set<number>());
  const unir = (a: number, b: number) => {
    if (!a || !b || a === b) return;
    vecinas[a - 1].add(b - 1);
    vecinas[b - 1].add(a - 1);
  };
  for (let f = 0; f < n; f++) {
    for (let c = 0; c < n; c++) {
      for (const paso of [1, 2]) {
        if (c + paso < n) unir(celdas[f * n + c], celdas[f * n + c + paso]);
        if (f + paso < n) unir(celdas[f * n + c], celdas[(f + paso) * n + c]);
      }
    }
  }
  return { celdas, vecinas };
}

/**
 * Un tono distinto para cada parroquia de un cantón, y los más parecidos, lejos entre sí. Las `partidas`
 * (cabeceras que se ven por sus urbanas) no se pintan: toman el de una de ellas.
 */
export function tonosUnicos(formas: CantonGeo[], partidas: ReadonlySet<string> = new Set()): Map<string, number> {
  if (!formas.length) return new Map();
  const suyas = formas.filter((f) => !partidas.has(f.id));
  const { vecinas } = vecindad(suyas);
  const n = RUEDA.length;
  // Con más formas que tonos se repite: en El Oro no pasa (Santa Rosa tiene 12)
  const tono = suyas.map((_, i) => i % n);
  // Lo peor de una es su vecina más parecida; lo que va mal pesa mucho más que lo que ya va bien
  const roce = (i: number) => [...vecinas[i]].reduce((t, v) => t + 1 / (lejania(tono[i], tono[v]) + 0.2) ** 2, 0);
  const total = () => suyas.reduce((t, _, i) => t + roce(i), 0);
  let mejor = total();
  for (let mejora = true; mejora; ) {
    mejora = false;
    for (let i = 0; i < suyas.length; i++) {
      for (let j = 0; j < n; j++) {
        const otra = tono.indexOf(j);
        const antes = tono[i];
        if (j === antes) continue;
        tono[i] = j;
        if (otra >= 0) tono[otra] = antes;
        const ahora = total();
        if (ahora < mejor - 1e-9) [mejor, mejora] = [ahora, true];
        else {
          if (otra >= 0) tono[otra] = j;
          tono[i] = antes;
        }
      }
    }
  }
  const puestos = new Map(suyas.map((f, i) => [f.id, tono[i]]));
  return new Map(formas.map((f) => [f.id, puestos.get(f.id) ?? tono[0] ?? 0]));
}

/**
 * Un tono para cada forma, distinto del de sus vecinas.
 */
export function tonos(formas: CantonGeo[]): Map<string, number> {
  if (!formas.length) return new Map();
  const { celdas, vecinas } = vecindad(formas);
  const puesto = new Map<number, number>();
  const usados = new Array<number>(TONOS).fill(0);
  const ocupados = (i: number) => new Set([...vecinas[i]].flatMap((v) => puesto.get(v) ?? []));
  // Una cabecera tapada por sus urbanas no gasta tono: va al final
  const celdasDe = new Array<number>(formas.length).fill(0);
  for (const c of celdas) if (c) celdasDe[c - 1]++;
  const tapada = (i: number) => celdasDe[i] < CUADRICULA / 4;
  while (puesto.size < formas.length) {
    const quedan = formas.map((_, k) => k).filter((k) => !puesto.has(k));
    // Primero la que menos opciones tiene
    const i = (quedan.some((k) => !tapada(k)) ? quedan.filter((k) => !tapada(k)) : quedan).reduce((a, b) => (ocupados(b).size - ocupados(a).size || vecinas[b].size - vecinas[a].size) > 0 ? b : a);
    const no = ocupados(i);
    const [tono] = usados.map((_, t) => t).sort((a, b) => Number(no.has(a)) - Number(no.has(b)) || usados[a] - usados[b] || a - b);
    puesto.set(i, tono);
    usados[tono]++;
  }
  return new Map(formas.map((f, i) => [f.id, puesto.get(i)!]));
}

/** Media de cada celda con las que tiene a `radio` pasos o menos, a lo ancho y a lo alto. */
export function desenfocar(origen: Float32Array, ancho: number, alto: number, radio: number): Float32Array {
  const [paso, salida] = [new Float32Array(origen.length), new Float32Array(origen.length)];
  const n = 2 * radio + 1;
  for (let f = 0; f < alto; f++) {
    let suma = 0;
    const en = (c: number) => origen[f * ancho + Math.min(ancho - 1, Math.max(0, c))];
    for (let c = -radio; c <= radio; c++) suma += en(c);
    for (let c = 0; c < ancho; c++) {
      paso[f * ancho + c] = suma / n;
      suma += en(c + radio + 1) - en(c - radio);
    }
  }
  for (let c = 0; c < ancho; c++) {
    let suma = 0;
    const en = (f: number) => paso[Math.min(alto - 1, Math.max(0, f)) * ancho + c];
    for (let f = -radio; f <= radio; f++) suma += en(f);
    for (let f = 0; f < alto; f++) {
      salida[f * ancho + c] = suma / n;
      suma += en(f + radio + 1) - en(f - radio);
    }
  }
  return salida;
}

/** Metros hasta los que una celda unida al mar es mar. */
const NIVEL_MAR = 0.9;
/** Los canales de menos de unos 900 m no se pintan: a esta escala son manchas. */
const CANAL = 3;

/** El grupo más grande de celdas seguidas que cumplen. */
function mayorGrupo(cumple: (i: number) => boolean, ancho: number, alto: number): Float32Array {
  const visto = new Uint8Array(ancho * alto);
  let mayor: number[] = [];
  for (let i = 0; i < visto.length; i++) {
    if (visto[i] || !cumple(i)) continue;
    const grupo = [i];
    visto[i] = 1;
    for (let k = 0; k < grupo.length; k++) {
      const [q, c] = [grupo[k], grupo[k] % ancho];
      for (const v of [c > 0 ? q - 1 : -1, c < ancho - 1 ? q + 1 : -1, q - ancho, q + ancho]) {
        if (v < 0 || v >= visto.length || visto[v] || !cumple(v)) continue;
        visto[v] = 1;
        grupo.push(v);
      }
    }
    if (grupo.length > mayor.length) mayor = grupo;
  }
  const salida = new Float32Array(visto.length);
  for (const i of mayor) salida[i] = 1;
  return salida;
}

/**
 * El mar, de 0 a 1. La altura sola no basta: las camaroneras y los manglares también están a cero y
 * salían como charcos. Es mar lo que está a cero y se une al golfo por un paso ancho.
 */
export function mascaraMar(metros: Float32Array, ancho: number, alto: number): Float32Array {
  const suavizar = (m: Float32Array, radio: number) => desenfocar(desenfocar(m, ancho, alto, radio), ancho, alto, radio);
  // Al suavizar, lo estrecho baja de la mitad y se corta; lo que queda suelto tras el corte, fuera
  const unido = suavizar(mayorGrupo((i) => metros[i] <= NIVEL_MAR, ancho, alto), CANAL);
  return suavizar(mayorGrupo((i) => unido[i] > 0.55, ancho, alto), 2);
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
