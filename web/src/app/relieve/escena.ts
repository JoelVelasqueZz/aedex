/**
 * El Oro en tres dimensiones. Este archivo (y con él `three`) solo se descarga donde se usa: la
 * entrada y la vista provincial del mapa. No hay bucle continuo: se dibuja cuando algo cambia.
 */
import {
  BufferAttribute, BufferGeometry, Color, ColorManagement, CylinderGeometry, DataTexture, DataUtils, DoubleSide, HalfFloatType,
  InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearSRGBColorSpace, Matrix4, Mesh, NearestFilter, PerspectiveCamera, PlaneGeometry, RGBAFormat,
  RedFormat, Scene, ShaderMaterial, TorusGeometry, Vector2, Vector3, Vector4, WebGLRenderer,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Calidad, NIVELES, Nivel, REPOSO_SOFTWARE } from './calidad';
import type { Caja, Margen } from './rotulos';
import { CantonGeo, Marco, MedidasRelieve, Punto, Territorio, alturaEn, cantonEn, desenfocar, juntar, limites, mascaraMar, numerar, puntosDentro } from './datos-relieve';
import { CIELO_FRAGMENTO, CIELO_VERTICE, COLUMNA_FRAGMENTO, COLUMNA_VERTICE, TERRENO_FRAGMENTO, TERRENO_VERTICE } from './sombreado';

/** Una unidad de la escena son 10 km. */
const KM = 0.1;
const GRADO_LAT = 110.57;
const GRADO_LNG = 111.32;
/** El relieve se dibuja 2,6 veces más alto de lo que es: a esta escala, la sierra real apenas se vería. */
export const EXAGERACION = 2.6;
const MAX_CANTONES = 15;
/** Puntos de los límites por cada punto del relieve: de cerca no se ven escalones. */
const FINURA = 4;
/** Parroquias que caben en un cantón, urbanas incluidas; es también el tamaño de las listas del sombreado. */
const MAX_PARROQUIAS = 32;
/** Celdas por lado de la imagen que dice de qué parroquia es cada punto. */
const LADO_PARROQUIAS = 1536;
/** Lo que se espera, ya quieto, para volver a dibujar con todo el detalle. */
const PAUSA_REPOSO = 140;
/** Lo que tarda el mapa en ocupar el hueco de un panel que se pliega. */
const AJUSTE = 340;
/** Hasta dónde se acerca la cámara, para distinguir las parroquias urbanas. */
const MAS_CERCA = 0.5;
/** Hasta dónde se aleja la cámara. */
const LEJOS = 30;
/** Lo aprendido vale para toda la visita: el mapa no vuelve a empezar de cero tras la entrada. */
let nivelAprendido = 0;

export interface TinteCanton {
  id: string;
  /** Nombre del token de color, sin los dos guiones. */
  color: string;
  sinDatos: boolean;
  /** El que se recomienda: color más firme y contorno. */
  guia: boolean;
}

/** Una parroquia del cantón que se mira. Las urbanas van después de su cabecera, para quedar encima. */
export interface ZonaParroquia extends CantonGeo {
  /** Nombre del token de color, sin los dos guiones. */
  color: string;
}

export type TipoColumna = 'con-huevos' | 'sin-huevos' | 'sin-lectura';
export interface Columna {
  id: string;
  lng: number;
  lat: number;
  /** Entre 0 y 1, respecto a la mayor. */
  altura: number;
  tipo: TipoColumna;
  color: string;
}

export interface Opciones {
  modo: 'portada' | 'mapa';
  /** false con «Reducir animaciones»: todo queda en su sitio final. */
  animar: boolean;
  /** Dibuja el procesador: se empieza por el nivel más ligero. */
  porSoftware: boolean;
  /** Se pidió «Alta calidad»: no baja el detalle al moverse. */
  alta: boolean;
  /** Va lento incluso con el mínimo detalle. */
  alAgotarse?: () => void;
  alDibujar?: () => void;
}

interface Movimiento {
  empieza: number;
  dura: number;
  paso: (t: number) => void;
  fin?: () => void;
}

interface Vista {
  /** Punto que mira la cámara. */
  hacia: Vector3;
  distancia: number;
  /** Grados: 0 mira al norte; positivo, desde el oeste. */
  giro: number;
  /** Grados sobre el horizonte. */
  subida: number;
}

const suave = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const frena = (t: number) => 1 - (1 - t) ** 4;
const RAD = Math.PI / 180;

const respirar = () => new Promise<void>((r) => setTimeout(r));

/** Número de cantón de cada punto, por barrido de filas: sin mezclas en los bordes. */
function texturaCantones(territorio: Territorio): DataTexture {
  const { ancho, alto, oeste, este, sur, norte } = territorio.relieve;
  const [w, h] = [ancho * FINURA, alto * FINURA];
  return texturaNumeros(numerar(territorio.cantones, [oeste, sur, este, norte], w, h), w, h);
}

function texturaNumeros(datos: Uint8Array, w: number, h: number): DataTexture {
  const t = new DataTexture(datos, w, h, RedFormat);
  t.minFilter = t.magFilter = NearestFilter;
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
}

/** Límites: los que comparten dos cantones y el de la provincia. */
async function texturaLineas(territorio: Territorio, metros: Float32Array): Promise<DataTexture> {
  const m = territorio.relieve;
  // La costa ya se ve por el color: sin línea, los esteros y las islas no se enredan
  const enCosta = (a: Punto, b: Punto) => {
    const [x, y] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    return [0.012, 0.03, 0.05].flatMap((r) => [[r, 0], [-r, 0], [0, r], [0, -r], [r, r], [-r, -r], [r, -r], [-r, r]]).some(([dx, dy]) => (alturaEn(metros, m, [x + dx, y + dy]) ?? 9) < 0.6);
  };
  const { ancho, alto, oeste, este, sur, norte } = territorio.relieve;
  const [w, h] = [ancho * FINURA, alto * FINURA];
  const veces = new Map<string, { a: Punto; b: Punto; n: number }>();
  for (const c of territorio.cantones) {
    for (const anillo of c.poligonos.flat()) {
      for (let i = 1; i < anillo.length; i++) {
        const clave = [anillo[i - 1], anillo[i]].map(String).sort().join('|');
        const previo = veces.get(clave);
        if (previo) previo.n++;
        else veces.set(clave, { a: anillo[i - 1], b: anillo[i], n: 1 });
      }
    }
  }
  await respirar();
  const trazar = (deProvincia: boolean, grosor: number) => {
    const papel = document.createElement('canvas');
    [papel.width, papel.height] = [w, h];
    const p = papel.getContext('2d', { willReadFrequently: true })!;
    p.strokeStyle = 'white';
    p.lineWidth = grosor;
    p.lineCap = 'round';
    p.beginPath();
    for (const { a, b, n } of veces.values()) {
      if ((n === 1) !== deProvincia || (deProvincia && enCosta(a, b))) continue;
      p.moveTo(((a[0] - oeste) / (este - oeste)) * w, ((norte - a[1]) / (norte - sur)) * h);
      p.lineTo(((b[0] - oeste) / (este - oeste)) * w, ((norte - b[1]) / (norte - sur)) * h);
    }
    p.stroke();
    return p.getImageData(0, 0, w, h).data;
  };
  const [dentro, fuera] = [trazar(false, 0.8 * FINURA), trazar(true, 1.2 * FINURA)];
  const datos = new Uint8Array(w * h * 4);
  for (let i = 0; i < datos.length; i += 4) {
    datos[i] = dentro[i + 3];
    datos[i + 1] = fuera[i + 3];
  }
  const t = new DataTexture(datos, w, h, RGBAFormat);
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

export class Escena {
  private readonly pintor: WebGLRenderer;
  private readonly escena = new Scene();
  private readonly camara = new PerspectiveCamera(32, 1, 0.1, 80);
  private readonly mandos?: OrbitControls;
  private readonly u;
  private readonly uColumnas = { uTiempo: { value: 1 }, uSol: { value: new Vector3(0, 1, 0) }, uGrosor: { value: 1 }, uEstira: { value: 1 } };
  private readonly uCielo = { uArriba: { value: new Color() }, uAbajo: { value: new Color() }, uNiebla: { value: new Color() } };
  private readonly medida: Vector2;
  private readonly movimientos = new Set<Movimiento>();
  private grupos: InstancedMesh[] = [];
  private alturaPrevia = new Map<string, number>();
  private cuadro = 0;
  private ultimo = 0;
  private readonly calidad: Calidad;
  private readonly terreno: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly mallas = new Map<number, BufferGeometry>();
  private enMarcha = false;
  /** Con todo el detalle, que es como se ve quieto. */
  private afinada = false;
  private reposo?: ReturnType<typeof setTimeout>;
  private margen: Margen = { izquierda: 0, derecha: 0, abajo: 0 };
  private margenFinal = this.margen;
  /** La vista general tal cual, sin que nadie la haya movido: puede volver a encuadrarse sola. */
  private intacta = true;
  private sitios = new Map<string, Punto[]>();
  private barras: { pie: Vector3; alto: number }[] = [];
  private tamano = { ancho: 1, alto: 1 };
  private vista: Vista;
  private inclinacion = { x: 0, y: 0, metaX: 0, metaY: 0 };
  private destruida = false;
  private preparada = false;

  static async crear(lienzo: HTMLCanvasElement, territorio: Territorio, metros: Float32Array, opciones: Opciones): Promise<Escena> {
    ColorManagement.enabled = false; // los colores salen tal cual de tokens.css
    const { ancho, alto } = territorio.relieve;
    const km = metros.map((m) => m / 1000);
    await respirar();
    const [cerca, lejos] = [desenfocar(km, ancho, alto, 4), desenfocar(km, ancho, alto, 18)];
    await respirar();
    const mar = mascaraMar(metros, ancho, alto);
    await respirar();
    const datos = new Uint16Array(km.length * 4);
    for (let i = 0; i < km.length; i++) {
      datos[i * 4] = DataUtils.toHalfFloat(km[i]);
      datos[i * 4 + 1] = DataUtils.toHalfFloat((cerca[i] - km[i]) * 0.9 + (lejos[i] - km[i]) * 0.45);
      datos[i * 4 + 2] = DataUtils.toHalfFloat(mar[i]);
    }
    await respirar();
    const altura = new DataTexture(datos, ancho, alto, RGBAFormat, HalfFloatType);
    altura.minFilter = altura.magFilter = LinearFilter;
    altura.needsUpdate = true;
    const cantones = texturaCantones(territorio);
    await respirar();
    const lineas = await texturaLineas(territorio, metros);
    const e = new Escena(lienzo, territorio, metros, { altura, cantones, lineas }, opciones);
    // La tarjeta gráfica prepara los programas en segundo plano; hasta entonces no se dibuja
    await e.pintor.compileAsync(e.escena, e.camara).catch(() => {});
    e.preparada = true;
    return e;
  }

  private constructor(
    private readonly lienzo: HTMLCanvasElement,
    private readonly territorio: Territorio,
    private readonly metros: Float32Array,
    texturas: { altura: DataTexture; cantones: DataTexture; lineas: DataTexture },
    private readonly opciones: Opciones,
  ) {
    const m = territorio.relieve;
    const latMedia = ((m.norte + m.sur) / 2) * RAD;
    this.medida = new Vector2((m.este - m.oeste) * GRADO_LNG * Math.cos(latMedia) * KM, (m.norte - m.sur) * GRADO_LAT * KM);
    this.pintor = new WebGLRenderer({ canvas: lienzo, antialias: opciones.alta || !opciones.porSoftware, alpha: true, powerPreference: 'high-performance' });
    // Leer el informe de cada programa detiene la página hasta que termina de compilar
    this.pintor.debug.checkShaderErrors = false;
    this.pintor.outputColorSpace = LinearSRGBColorSpace;
    this.pintor.setClearColor(0, 0);
    this.calidad = new Calidad(opciones.alta ? 0 : opciones.porSoftware ? NIVELES.length - 1 : nivelAprendido, opciones.alta);
    this.u = {
      uAltura: { value: texturas.altura },
      uCantones: { value: texturas.cantones },
      uLineas: { value: texturas.lineas },
      uPaso: { value: new Vector2(1 / m.ancho, 1 / m.alto) },
      uMedida: { value: this.medida },
      uExagera: { value: KM * EXAGERACION },
      uAlza: { value: 1 },
      uSol: { value: new Vector3(0, 1, 0) },
      uColorSol: { value: new Color() }, uColorSombra: { value: new Color() }, uNiebla: { value: new Color() },
      uMar: { value: new Color() }, uMarHondo: { value: new Color() }, uCosta: { value: new Color() }, uValle: { value: new Color() },
      uMonte: { value: new Color() }, uCumbre: { value: new Color() }, uLinea: { value: new Color() }, uBorde: { value: new Color() },
      uVecino: { value: new Color() },
      uTinte: { value: Array.from({ length: MAX_CANTONES }, () => new Vector4()) },
      uTrama: { value: new Array<number>(MAX_CANTONES).fill(0) },
      uTinteGeneral: { value: 1 },
      uEncima: { value: 0 }, uGuia: { value: 0 }, uFoco: { value: 0 }, uFuerzaFoco: { value: 0 },
      uBarrido: { value: 5 }, uLimite: { value: opciones.modo === 'mapa' ? 0.95 : 0.5 }, uBrillo: { value: 0.55 }, uCurvas: { value: opciones.modo === 'portada' ? 0.5 : 0.34 },
      uParroquias: { value: texturaNumeros(new Uint8Array(1), 1, 1) }, uMarco: { value: new Vector4(0, 0, 1, 1) },
      uDetalle: { value: texturaNumeros(new Uint8Array(1), 1, 1) }, uMarcoDetalle: { value: new Vector4(2, 2, 1, 1) },
      uTono: { value: Array.from({ length: MAX_PARROQUIAS }, () => new Color()) },
      uElegida: { value: new Array<number>(MAX_PARROQUIAS).fill(0) },
      uDivision: { value: 0 }, uHayElegida: { value: 0 }, uParroquiaEncima: { value: 0 },
      uPasosSombra: { value: 26 }, uCamara: { value: this.camara.position }, uLejos: { value: 22 },
    };
    this.terreno = new Mesh(
      this.malla(NIVELES[0].malla),
      new ShaderMaterial({
        uniforms: this.u, vertexShader: TERRENO_VERTICE, fragmentShader: TERRENO_FRAGMENTO,
        side: DoubleSide, transparent: true, premultipliedAlpha: true,
      }),
    );
    this.terreno.frustumCulled = false;
    const cielo = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({ uniforms: this.uCielo, vertexShader: CIELO_VERTICE, fragmentShader: CIELO_FRAGMENTO, depthWrite: false, depthTest: false }));
    cielo.frustumCulled = false;
    cielo.renderOrder = -1;
    this.escena.add(cielo, this.terreno);
    this.vista = this.vistaGeneral();
    this.colores();
    this.hora(1);
    this.colocar(this.vista);
    if (opciones.modo === 'mapa') {
      this.mandos = new OrbitControls(this.camara, lienzo);
      Object.assign(this.mandos, {
        enableDamping: opciones.animar, dampingFactor: 0.12, minDistance: MAS_CERCA, maxDistance: LEJOS,
        minPolarAngle: 0.12, maxPolarAngle: 1.22, screenSpacePanning: false, zoomSpeed: 0.7, rotateSpeed: 0.55,
      });
      this.mandos.target.copy(this.vista.hacia);
      this.mandos.addEventListener('change', () => this.pedir());
      // Si alguien toma el mando a mitad de un vuelo, manda la persona
      this.mandos.addEventListener('start', () => {
        this.intacta = false;
        this.repetir = undefined;
        this.soltarVuelo();
      });
    }
  }

  // ---- Construcción ----

  private malla(cada: number): BufferGeometry {
    const hecha = this.mallas.get(cada) ?? this.cuadricula(cada);
    this.mallas.set(cada, hecha);
    return hecha;
  }

  private cuadricula(cada: number): BufferGeometry {
    const { ancho, alto } = this.territorio.relieve;
    const [nx, nz] = [Math.floor(ancho / cada), Math.floor(alto / cada)];
    const [posicion, uv] = [new Float32Array((nx + 1) * (nz + 1) * 3), new Float32Array((nx + 1) * (nz + 1) * 2)];
    const indice = new Uint32Array(nx * nz * 6);
    for (let j = 0, i = 0; j <= nz; j++) {
      for (let k = 0; k <= nx; k++, i++) {
        const [u, v] = [k / nx, j / nz];
        posicion.set([(u - 0.5) * this.medida.x, 0, (v - 0.5) * this.medida.y], i * 3);
        uv.set([u, v], i * 2);
      }
    }
    for (let j = 0, i = 0; j < nz; j++) {
      for (let k = 0; k < nx; k++, i += 6) {
        const a = j * (nx + 1) + k;
        indice.set([a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2], i);
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(posicion, 3));
    g.setAttribute('uv', new BufferAttribute(uv, 2));
    g.setIndex(new BufferAttribute(indice, 1));
    return g;
  }

  // ---- Colores y luz ----

  private token(nombre: string): Color {
    return new Color(getComputedStyle(document.documentElement).getPropertyValue(`--${nombre}`).trim());
  }

  private luces = { sol: new Color(), alba: new Color() };

  /** Lee los colores del tema puesto; hay que llamarla al cambiarlo. */
  colores(): void {
    const leer = (u: { value: Color }, nombre: string) => u.value.copy(this.token(nombre));
    leer(this.u.uColorSombra, 'rel-sombra');
    leer(this.u.uNiebla, 'rel-niebla');
    leer(this.u.uMar, 'rel-mar');
    leer(this.u.uMarHondo, 'rel-mar-hondo');
    leer(this.u.uCosta, 'rel-costa');
    leer(this.u.uValle, 'rel-valle');
    leer(this.u.uMonte, 'rel-monte');
    leer(this.u.uCumbre, 'rel-cumbre');
    leer(this.u.uLinea, 'rel-linea');
    leer(this.u.uBorde, this.opciones.modo === 'mapa' ? 'rel-limite' : 'rel-borde');
    leer(this.u.uVecino, 'rel-vecino');
    this.pintarParroquias();
    leer(this.uCielo.uArriba, 'rel-cielo-alto');
    leer(this.uCielo.uAbajo, 'rel-cielo-bajo');
    leer(this.uCielo.uNiebla, 'rel-niebla');
    this.luces = { sol: this.token('rel-sol'), alba: this.token('rel-alba') };
    this.hora(this.horaActual);
    this.pedir();
  }

  private horaActual = 1;
  /** 0: el sol asoma; 1: media mañana. */
  private hora(t: number): void {
    this.horaActual = t;
    const giro = (this.opciones.modo === 'portada' ? 20 + 38 * (1 - t) : 318) * RAD;
    const subida = (4 + (this.opciones.modo === 'portada' ? 27 : 34) * t) * RAD;
    this.u.uSol.value.set(Math.sin(giro) * Math.cos(subida), Math.sin(subida), -Math.cos(giro) * Math.cos(subida));
    this.uColumnas.uSol.value.copy(this.u.uSol.value);
    this.u.uColorSol.value.copy(this.luces.alba).lerp(this.luces.sol, Math.min(1, t * 1.15));
  }

  // ---- Cámara ----

  private enEscena([lng, lat]: Punto, km = 0): Vector3 {
    const m = this.territorio.relieve;
    return new Vector3(
      ((lng - m.oeste) / (m.este - m.oeste) - 0.5) * this.medida.x,
      km * KM * EXAGERACION * this.u.uAlza.value,
      ((m.norte - lat) / (m.norte - m.sur) - 0.5) * this.medida.y,
    );
  }

  private vistaGeneral(margen = this.margen): Vista {
    const estrecha = this.tamano.ancho < this.tamano.alto;
    if (this.opciones.modo === 'portada') {
      return { hacia: this.enEscena([-79.93, -3.5], 0.3), distancia: estrecha ? 17 : 10.6, giro: 47, subida: 21 };
    }
    const [w, h] = [Math.max(1, this.tamano.ancho - margen.izquierda - margen.derecha), Math.max(1, this.tamano.alto - margen.abajo)];
    // Lo que hay que alejarse para que la provincia quepa a lo ancho y a lo alto del hueco libre
    const cabe = Math.max((17.6 * this.tamano.alto) / w, (13.8 * this.tamano.alto) / h);
    // En el teléfono se acerca a la costa, que es donde están las ovitrampas
    return { hacia: this.enEscena([-79.87, -3.51], 0), distancia: estrecha ? Math.min(24, Math.max(18.2, 22.5 / Math.max(0.5, w / h))) : Math.min(LEJOS, cabe), giro: -8, subida: 50 };
  }

  private colocar({ hacia, distancia, giro, subida }: Vista): void {
    const [g, s] = [(giro + this.inclinacion.x) * RAD, (subida + this.inclinacion.y) * RAD];
    this.camara.position.set(hacia.x - Math.sin(g) * Math.cos(s) * distancia, hacia.y + Math.sin(s) * distancia, hacia.z + Math.cos(g) * Math.cos(s) * distancia);
    this.camara.lookAt(hacia);
    this.mandos?.target.copy(hacia);
  }

  private vistaActual(): Vista {
    if (!this.mandos) return this.vista;
    const d = this.camara.position.clone().sub(this.mandos.target);
    const distancia = d.length();
    return { hacia: this.mandos.target.clone(), distancia, giro: Math.atan2(-d.x, d.z) / RAD, subida: Math.asin(d.y / distancia) / RAD };
  }

  private vuelo?: Movimiento;
  private soltarVuelo(): void {
    if (!this.vuelo) return;
    this.movimientos.delete(this.vuelo);
    this.vuelo.fin?.();
    this.vuelo = undefined;
  }

  /** Vuela hasta otra vista; se resuelve al llegar. */
  private volar(destino: Vista, dura: number): Promise<void> {
    this.soltarVuelo();
    const origen = this.vistaActual();
    this.vista = destino;
    const entre = (a: number, b: number, t: number) => a + (b - a) * t;
    return this.animar(dura, (t) => {
      const k = suave(t);
      // A mitad de camino se aleja un poco: se entiende de dónde a dónde se va
      const arco = Math.sin(Math.PI * k) * origen.hacia.distanceTo(destino.hacia) * 0.25;
      this.colocar({
        hacia: origen.hacia.clone().lerp(destino.hacia, k),
        distancia: entre(origen.distancia, destino.distancia, k) + arco,
        giro: entre(origen.giro, destino.giro, k),
        subida: entre(origen.subida, destino.subida, k),
      });
    }, (m) => (this.vuelo = m));
  }

  irAProvincia(dura = 1100): Promise<void> {
    this.sinDetalle();
    this.enfocar(0, dura);
    this.intacta = true;
    this.repetir = undefined;
    return this.volar(this.vistaGeneral(this.margenFinal), dura);
  }

  irACanton(id: string, dura = 1150): Promise<void> {
    const i = this.territorio.cantones.findIndex((c) => c.id === id);
    if (i < 0) return Promise.resolve();
    this.intacta = false;
    const [o, s, e, n] = limites(this.territorio.cantones[i]);
    this.enfocar(i + 1, dura * 0.7);
    this.sinDetalle();
    this.repetir = () => this.volar(this.encuadre([o, s, e, n], 1.24, 66), AJUSTE);
    return this.volar(this.encuadre([o, s, e, n], 1.24, 66), dura);
  }

  /** Si aparece un panel o un aviso, se vuelve a encuadrar; no si la persona ya movió la cámara. */
  private repetir?: () => Promise<void>;

  /** Una zona, centrada en el hueco que dejan los paneles y los avisos de arriba. */
  private encuadre(marco: Marco, aire: number, subida: number): Vista {
    const [o, s, e, n] = marco;
    const distancia = this.alejarse(marco, aire);
    const hacia = this.enEscena([(o + e) / 2, (s + n) / 2], this.kmEn([(o + e) / 2, (s + n) / 2]));
    hacia.z -= ((this.margenFinal.arriba ?? 0) / 2) * ((0.573 * distancia) / this.tamano.alto);
    return { hacia, distancia, giro: 0, subida };
  }

  /** Lo que hay que alejarse para que una zona quepa en el hueco que dejan los paneles. */
  private alejarse([o, s, e, n]: Marco, aire: number): number {
    const m = this.margenFinal;
    const [w, h] = [Math.max(1, this.tamano.ancho - m.izquierda - m.derecha), Math.max(1, this.tamano.alto - m.abajo - (m.arriba ?? 0))];
    const [ancho, alto] = [(e - o) * GRADO_LNG * KM, (n - s) * GRADO_LAT * KM];
    // Con 32° de apertura se ve 0,573 veces la distancia
    return Math.min(LEJOS, Math.max(MAS_CERCA * 1.4, (Math.max((ancho * this.tamano.alto) / w, (alto * this.tamano.alto) / h) * aire) / 0.573));
  }

  // ---- Parroquias del cantón que se mira ----
  private zonas: ZonaParroquia[] = [];
  private numeros?: { datos: Uint8Array; marco: Marco };

  /** Divide el cantón en estas parroquias; con la lista vacía vuelve a ser uno solo. */
  parroquias(lista: ZonaParroquia[]): void {
    const desde = this.u.uDivision.value;
    if (lista.length) {
      this.zonas = lista.slice(0, MAX_PARROQUIAS);
      for (const z of this.zonas) this.sitios.delete(z.id);
      const marco = this.holgado(juntar(this.zonas.map(limites)), 0.02);
      const datos = numerar(this.zonas, marco, LADO_PARROQUIAS, LADO_PARROQUIAS);
      this.numeros = { datos, marco };
      this.cambiarImagen(this.u.uParroquias, this.u.uMarco, datos, marco);
      this.sinDetalle();
      this.pintarParroquias();
    }
    this.u.uParroquiaEncima.value = 0;
    void this.animar(lista.length ? 620 : 380, (t) => (this.u.uDivision.value = desde + ((lista.length ? 1 : 0) - desde) * frena(t)));
  }

  /** Las elegidas: una, o la cabecera con sus urbanas. */
  resaltar(ids: string[]): void {
    this.zonas.forEach((z, i) => (this.u.uElegida.value[i] = ids.includes(z.id) ? 1 : 0));
    const [desde, hasta] = [this.u.uHayElegida.value, this.zonas.some((z) => ids.includes(z.id)) ? 1 : 0];
    void this.animar(320, (t) => (this.u.uHayElegida.value = desde + (hasta - desde) * frena(t)));
  }

  /** Se acerca a una parroquia lo bastante para distinguirla. */
  irAParroquia(id: string, dura = 900): Promise<void> {
    const zona = this.zonas.find((z) => z.id === id);
    if (!zona) return Promise.resolve();
    this.intacta = false;
    const marco = limites(zona);
    // De cerca, los bordes se calculan otra vez solo para lo que se mira
    const cerca = this.holgado(marco, 0.7);
    this.cambiarImagen(this.u.uDetalle, this.u.uMarcoDetalle, numerar(this.zonas, cerca, LADO_PARROQUIAS, LADO_PARROQUIAS), cerca);
    this.repetir = () => this.volar(this.encuadre(marco, 1.75, 62), AJUSTE);
    return this.volar(this.encuadre(marco, 1.75, 62), dura);
  }

  encimaDeParroquia(id: string | null): void {
    const n = this.zonas.findIndex((z) => z.id === id) + 1;
    if (this.u.uParroquiaEncima.value === n) return;
    this.u.uParroquiaEncima.value = n;
    this.pedir();
  }

  private holgado([o, s, e, n]: Marco, aire: number): Marco {
    const [x, y] = [(e - o) * aire, (n - s) * aire];
    return [o - x, s - y, e + x, n + y];
  }

  private cambiarImagen(imagen: { value: DataTexture }, donde: { value: Vector4 }, datos: Uint8Array, [o, s, e, n]: Marco): void {
    const m = this.territorio.relieve;
    imagen.value.dispose();
    imagen.value = texturaNumeros(datos, LADO_PARROQUIAS, LADO_PARROQUIAS);
    donde.value.set((o - m.oeste) / (m.este - m.oeste), (m.norte - n) / (m.norte - m.sur), (m.este - m.oeste) / (e - o), (m.norte - m.sur) / (n - s));
  }

  private sinDetalle(): void {
    this.u.uMarcoDetalle.value.set(2, 2, 1, 1);
  }

  private pintarParroquias(): void {
    this.zonas.forEach((z, i) => this.u.uTono.value[i].copy(this.token(z.color)));
  }

  private parroquiaEn([lng, lat]: Punto): string | null {
    if (!this.numeros || this.u.uDivision.value < 0.5) return null;
    const [o, s, e, n] = this.numeros.marco;
    const [c, f] = [Math.floor(((lng - o) / (e - o)) * LADO_PARROQUIAS), Math.floor(((n - lat) / (n - s)) * LADO_PARROQUIAS)];
    if (c < 0 || f < 0 || c >= LADO_PARROQUIAS || f >= LADO_PARROQUIAS) return null;
    return this.zonas[this.numeros.datos[f * LADO_PARROQUIAS + c] - 1]?.id ?? null;
  }

  private enfocar(canton: number, dura: number): void {
    const desde = this.u.uFuerzaFoco.value;
    if (canton) this.u.uFoco.value = canton;
    void this.animar(dura, (t) => (this.u.uFuerzaFoco.value = desde + ((canton ? 1 : 0) - desde) * frena(t)));
  }

  /** La llegada: amanece, el territorio se descubre de la costa a la sierra y la cámara entra desde el golfo. */
  async amanecer(): Promise<void> {
    const final = this.vistaGeneral();
    this.vista = final;
    if (!this.opciones.animar) {
      this.colocar(final);
      return this.pedir();
    }
    const portada = this.opciones.modo === 'portada';
    const inicio: Vista = portada
      ? { hacia: this.enEscena([-80.15, -3.36], 0), distancia: final.distancia * 1.32, giro: 74, subida: 10 }
      : { ...final, distancia: final.distancia * 1.14, giro: final.giro - 14, subida: 36 };
    const dura = portada ? 4200 : 1500;
    this.llegando = true;
    await this.animar(dura, (t) => {
      const k = frena(t);
      // Si entretanto se pliega un panel, se llega al encuadre nuevo
      const final = this.vista;
      const elegido = !!this.vuelo;
      this.hora(portada ? Math.min(1, t * 1.1) : 0.55 + 0.45 * k);
      this.u.uAlza.value = portada ? 1 : 0.25 + 0.75 * frena(Math.min(1, t * 1.4));
      this.u.uBarrido.value = portada ? 4.6 * Math.min(1, t * 1.25) ** 1.5 : 5;
      // Si ya se tocó un cantón, manda ese vuelo
      if (elegido) return;
      this.colocar({
        hacia: inicio.hacia.clone().lerp(final.hacia, k),
        distancia: inicio.distancia + (final.distancia - inicio.distancia) * k,
        giro: inicio.giro + (final.giro - inicio.giro) * k,
        subida: inicio.subida + (final.subida - inicio.subida) * k,
      });
    });
    this.llegando = false;
    this.u.uBarrido.value = 5;
  }
  private llegando = false;

  /** Al entrar al panel, la cámara avanza sobre la costa. */
  avanzar(): Promise<void> {
    if (!this.opciones.animar) return Promise.resolve();
    const v = this.vistaActual();
    return this.volar({ hacia: this.enEscena([-79.86, -3.47], 0.2), distancia: v.distancia * 0.62, giro: v.giro - 16, subida: v.subida + 12 }, 900);
  }

  /** La escena acompaña al cursor unos grados, solo en la portada. */
  inclinar(x: number, y: number): void {
    if (!this.opciones.animar) return;
    [this.inclinacion.metaX, this.inclinacion.metaY] = [x * 5, y * 2.4];
    this.pedir();
  }

  // ---- Datos ----

  tenir(tintes: TinteCanton[]): void {
    const destino = this.territorio.cantones.map((c) => {
      const t = tintes.find((x) => x.id === c.id);
      const color = t ? this.token(t.color) : new Color();
      return { v: new Vector4(color.r, color.g, color.b, !t ? 0 : t.guia ? 0.78 : 0.5), trama: t?.sinDatos ? 1 : 0 };
    });
    this.u.uGuia.value = this.territorio.cantones.findIndex((c) => tintes.some((t) => t.guia && t.id === c.id)) + 1;
    const origen = this.u.uTinte.value.map((v) => v.clone());
    destino.forEach((d, i) => {
      this.u.uTrama.value[i] = d.trama;
      // De transparente a color sin pasar por negro
      if (!origen[i].w) origen[i].set(d.v.x, d.v.y, d.v.z, 0);
    });
    void this.animar(520, (t) => destino.forEach((d, i) => this.u.uTinte.value[i].lerpVectors(origen[i], d.v, frena(t))));
  }

  encima(id: string | null): void {
    const n = id ? this.territorio.cantones.findIndex((c) => c.id === id) + 1 : 0;
    if (this.u.uEncima.value === n) return;
    this.u.uEncima.value = n;
    this.pedir();
  }

  /** Una columna por ovitrampa: crece o baja desde la altura que tenía. */
  columnas(lista: Columna[]): void {
    for (const g of this.grupos) {
      this.escena.remove(g);
      g.geometry.dispose();
      (g.material as ShaderMaterial).dispose();
    }
    this.grupos = [];
    this.barras = [];
    const nuevas = new Map<string, number>();
    const crear = (suyas: Columna[], geometria: BufferGeometry, radio: number, alto: (c: Columna) => number) => {
      if (!suyas.length) return;
      const color = new Float32Array(suyas.length * 3);
      const [desde, hasta, turno, encima] = [0, 1, 2, 3].map(() => new Float32Array(suyas.length));
      const material = new ShaderMaterial({ uniforms: this.uColumnas, vertexShader: COLUMNA_VERTICE, fragmentShader: COLUMNA_FRAGMENTO });
      const malla = new InstancedMesh(geometria, material, suyas.length);
      const matriz = new Matrix4();
      suyas.forEach((c, i) => {
        const p = this.enEscena([c.lng, c.lat], this.kmEn([c.lng, c.lat]));
        malla.setMatrixAt(i, matriz.makeScale(radio, 1, radio).setPosition(p.x, p.y + 0.004, p.z));
        this.token(c.color).toArray(color, i * 3);
        desde[i] = this.alturaPrevia.get(c.id) ?? 0;
        hasta[i] = alto(c);
        if (c.tipo === 'con-huevos') this.barras.push({ pie: p, alto: hasta[i] });
        turno[i] = Math.min(1, Math.max(0, p.x / this.medida.x + 0.5));
        nuevas.set(c.id, hasta[i]);
      });
      geometria.setAttribute('aColor', new InstancedBufferAttribute(color, 3));
      geometria.setAttribute('aDesde', new InstancedBufferAttribute(desde, 1));
      geometria.setAttribute('aHasta', new InstancedBufferAttribute(hasta, 1));
      geometria.setAttribute('aTurno', new InstancedBufferAttribute(turno, 1));
      geometria.setAttribute('aEncima', new InstancedBufferAttribute(encima, 1));
      malla.frustumCulled = false;
      malla.userData['ids'] = suyas.map((c) => c.id);
      this.escena.add(malla);
      this.grupos.push(malla);
    };
    const de = (tipo: TipoColumna) => lista.filter((c) => c.tipo === tipo);
    const cilindro = (lados: number) => new CylinderGeometry(1, 1, 1, lados).translate(0, 0.5, 0);
    crear(de('con-huevos'), cilindro(20), 0.034, (c) => 0.1 + 1.25 * c.altura);
    crear(de('sin-huevos'), cilindro(20), 0.036, () => 0.03);
    crear(de('sin-lectura'), new TorusGeometry(1, 0.24, 6, 20).rotateX(Math.PI / 2).scale(1, 0.04, 1), 0.036, () => 1);
    this.alturaPrevia = nuevas;
    void this.animar(850, (t) => (this.uColumnas.uTiempo.value = t));
  }

  /** Resalta una ovitrampa (o ninguna). */
  senalar(id: string | null): void {
    for (const g of this.grupos) {
      const atributo = g.geometry.getAttribute('aEncima') as InstancedBufferAttribute;
      (g.userData['ids'] as string[]).forEach((x, i) => atributo.setX(i, x === id ? 1 : 0));
      atributo.needsUpdate = true;
    }
    this.pedir();
  }

  // ---- Consultas ----

  private kmEn(p: Punto): number {
    return (alturaEn(this.metros, this.territorio.relieve, p) ?? 0) / 1000;
  }

  /** Dónde cae un lugar en el lienzo, en píxeles; `null` si queda detrás de la cámara. */
  proyectar(p: Punto, extraKm = 0): { x: number; y: number } | null {
    const v = this.enEscena(p, this.kmEn(p) + extraKm).project(this.camara);
    if (v.z > 1) return null;
    return { x: ((v.x + 1) / 2) * this.tamano.ancho, y: ((1 - v.y) / 2) * this.tamano.alto };
  }

  /** Dónde puede ir el nombre de un cantón, del mejor sitio al peor. */
  sitiosDe(id: string): Punto[] {
    let s = this.sitios.get(id);
    if (!s) {
      const c = [...this.territorio.cantones, ...this.zonas].find((x) => x.id === id);
      this.sitios.set(id, (s = c ? puntosDentro(c) : []));
    }
    return s;
  }

  /** Lo que ocupan en el lienzo las columnas con huevos, para no taparlas con un rótulo. */
  cajasDeColumnas(): Caja[] {
    const v = new Vector3();
    const enPantalla = (x: number, y: number, z: number) => {
      v.set(x, y, z).project(this.camara);
      return [((v.x + 1) / 2) * this.tamano.ancho, ((1 - v.y) / 2) * this.tamano.alto];
    };
    return this.barras.map(({ pie, alto: entero }) => {
      const alto = entero * this.uColumnas.uEstira.value;
      const [x, y] = enPantalla(pie.x, pie.y, pie.z);
      const [cx, cy] = enPantalla(pie.x, pie.y + alto, pie.z);
      return { x: Math.min(x, cx) - 4, y: Math.min(y, cy), ancho: Math.abs(x - cx) + 8, alto: Math.abs(y - cy) };
    });
  }

  /** Lo que hay bajo un punto del lienzo. */
  bajo(x: number, y: number): { lugar: Punto; metros: number; canton: CantonGeo | null; parroquia: string | null } | null {
    const desde = this.camara.position;
    const rayo = new Vector3((x / this.tamano.ancho) * 2 - 1, 1 - (y / this.tamano.alto) * 2, 0.5).unproject(this.camara).sub(desde).normalize();
    if (rayo.y >= -0.01) return null;
    const m = this.territorio.relieve;
    const lugarEn = (p: Vector3): Punto => [
      m.oeste + (p.x / this.medida.x + 0.5) * (m.este - m.oeste),
      m.norte - (p.z / this.medida.y + 0.5) * (m.norte - m.sur),
    ];
    const libre = (t: number) => {
      const p = desde.clone().addScaledVector(rayo, t);
      return p.y - (alturaEn(this.metros, m, lugarEn(p)) ?? 0) * 0.001 * KM * EXAGERACION;
    };
    const techo = (m.maximoM / 1000) * KM * EXAGERACION;
    let t = Math.max(0, (desde.y - techo) / -rayo.y);
    const fin = desde.y / -rayo.y;
    const paso = Math.max(0.01, (fin - t) / 220);
    while (t < fin && libre(t) > 0) t += paso;
    let [a, b] = [t - paso, t];
    for (let i = 0; i < 8; i++) {
      const medio = (a + b) / 2;
      if (libre(medio) > 0) a = medio;
      else b = medio;
    }
    const lugar = lugarEn(desde.clone().addScaledVector(rayo, b));
    const metros = alturaEn(this.metros, m, lugar);
    if (metros === null) return null;
    const i = cantonEn(this.territorio.cantones, lugar);
    return { lugar, metros, canton: i < 0 ? null : this.territorio.cantones[i], parroquia: this.parroquiaEn(lugar) };
  }

  // ---- Dibujo ----

  medir(ancho: number, alto: number, margen = this.margen): void {
    if (ancho < 2 || alto < 2) return;
    const primera = this.tamano.ancho === 1;
    const antes = this.margen;
    const arriba = margen.arriba !== this.margenFinal.arriba;
    const cambia = (['izquierda', 'derecha', 'abajo'] as const).some((l) => margen[l] !== this.margenFinal[l]);
    this.tamano = { ancho, alto };
    this.margenFinal = margen;
    if ((cambia || arriba) && !primera) void this.repetir?.();
    if (cambia && !primera && this.mandos && this.opciones.animar) {
      // Un panel se abre o se pliega: el mapa se corre a la vez, sin saltar
      this.encuadrar();
      if (this.intacta && this.llegando) this.vista = this.vistaGeneral(margen);
      else if (this.intacta) void this.volar(this.vistaGeneral(margen), AJUSTE);
      void this.animar(AJUSTE, (t) => {
        // Si llega otro cambio a mitad, manda el último
        if (this.margenFinal !== margen) return;
        const k = suave(t);
        const entre = (l: 'izquierda' | 'derecha' | 'abajo') => antes[l] + (margen[l] - antes[l]) * k;
        this.margen = { izquierda: entre('izquierda'), derecha: entre('derecha'), abajo: entre('abajo') };
        this.encuadrar();
      });
      return;
    }
    this.margen = margen;
    this.encuadrar();
    if (!this.movimientos.size && (primera || !this.mandos || (cambia && this.intacta))) this.colocar((this.vista = this.vistaGeneral()));
    this.detalle(this.enReposo());
    this.dibujar();
  }

  private lejosBase = 22;

  /** El centro de la escena queda en el hueco que dejan los paneles. */
  private encuadrar(): void {
    const [{ ancho, alto }, m] = [this.tamano, this.margen];
    this.camara.aspect = ancho / alto;
    this.camara.setViewOffset(ancho, alto, -(m.izquierda - m.derecha) / 2, m.abajo / 2, ancho, alto);
    this.camara.updateProjectionMatrix();
    // En una pantalla estrecha la cámara va más lejos: la bruma también
    this.lejosBase = Math.max(22, this.vistaGeneral().distancia * 1.34);
  }

  private enReposo(): Nivel {
    return this.opciones.porSoftware && !this.opciones.alta ? REPOSO_SOFTWARE : NIVELES[0];
  }

  /** Cambiar el tamaño borra el lienzo: después siempre se dibuja. */
  private detalle(n: Nivel): void {
    this.afinada = n === this.enReposo();
    const nitidez = Math.min(window.devicePixelRatio || 1, n.nitidez);
    const { ancho, alto } = this.tamano;
    if (this.puesto.nitidez !== nitidez || this.puesto.ancho !== ancho || this.puesto.alto !== alto) {
      this.puesto = { nitidez, ancho, alto };
      this.pintor.setPixelRatio(nitidez);
      this.pintor.setSize(ancho, alto, false);
    }
    this.u.uPasosSombra.value = n.pasosSombra;
    this.terreno.geometry = this.malla(n.malla);
  }
  private puesto = { nitidez: 0, ancho: 0, alto: 0 };

  private animar(dura: number, paso: (t: number) => void, alEmpezar?: (m: Movimiento) => void): Promise<void> {
    if (!this.opciones.animar || dura <= 0) {
      paso(1);
      this.pedir();
      return Promise.resolve();
    }
    return new Promise((fin) => {
      paso(0);
      const m = { empieza: performance.now(), dura, paso, fin };
      this.movimientos.add(m);
      alEmpezar?.(m);
      this.pedir();
    });
  }

  private pedir(): void {
    if (this.cuadro || this.destruida) return;
    this.cuadro = requestAnimationFrame((ahora) => {
      this.cuadro = 0;
      this.paso(ahora);
    });
  }

  private paso(ahora: number): void {
    const transcurrido = ahora - this.ultimo;
    this.ultimo = ahora;
    let sigue = false;
    for (const m of [...this.movimientos]) {
      const t = Math.min(1, Math.max(0, (ahora - m.empieza) / m.dura));
      m.paso(t);
      if (t >= 1) {
        this.movimientos.delete(m);
        m.fin?.();
      } else sigue = true;
    }
    const i = this.inclinacion;
    if (Math.abs(i.metaX - i.x) + Math.abs(i.metaY - i.y) > 0.01) {
      i.x += (i.metaX - i.x) * 0.07;
      i.y += (i.metaY - i.y) * 0.07;
      if (!sigue) this.colocar(this.vista);
      sigue = true;
    }
    if (!sigue && this.mandos?.update()) sigue = true;
    clearTimeout(this.reposo);
    if (sigue) {
      // El primer cuadro tras una pausa no dice nada de la velocidad
      if (this.enMarcha && this.calidad.anotar(transcurrido) && !this.opciones.porSoftware) nivelAprendido = this.calidad.nivel;
      this.detalle(NIVELES[this.calidad.nivel]);
      if (this.calidad.agotada) this.opciones.alAgotarse?.();
    }
    this.enMarcha = sigue;
    this.dibujar();
    if (sigue) this.pedir();
    else if (!this.afinada) {
      this.reposo = setTimeout(() => {
        if (this.destruida) return;
        this.detalle(this.enReposo());
        this.dibujar();
      }, PAUSA_REPOSO);
    }
  }

  private dibujar(): void {
    if (this.destruida || !this.preparada) return;
    const distancia = this.camara.position.distanceTo(this.mandos?.target ?? this.vista.hacia);
    this.uColumnas.uGrosor.value = Math.min(1.25, Math.max(0.06, distancia / 15));
    // En una pantalla estrecha un cantón ancho se mira de lejos: que no lo apague la bruma
    this.u.uLejos.value = Math.max(this.lejosBase, distancia * 1.8);
    // De cerca las columnas también bajan: si no, taparían la parroquia
    this.uColumnas.uEstira.value = Math.min(1, distancia / 8);
    this.camara.updateMatrixWorld();
    this.pintor.render(this.escena, this.camara);
    this.opciones.alDibujar?.();
  }

  destruir(): void {
    this.destruida = true;
    cancelAnimationFrame(this.cuadro);
    clearTimeout(this.reposo);
    for (const m of this.movimientos) m.fin?.();
    this.movimientos.clear();
    this.mandos?.dispose();
    this.u.uAltura.value.dispose();
    this.u.uCantones.value.dispose();
    this.u.uLineas.value.dispose();
    this.u.uParroquias.value.dispose();
    this.u.uDetalle.value.dispose();
    this.escena.traverse((o) => {
      if (o instanceof Mesh) {
        o.geometry.dispose();
        (o.material as ShaderMaterial).dispose();
      }
    });
    for (const g of this.mallas.values()) g.dispose();
    this.pintor.dispose();
    this.pintor.forceContextLoss();
    this.lienzo.width = 0;
  }
}
