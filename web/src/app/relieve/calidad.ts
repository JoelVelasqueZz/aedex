/** Cuánto detalle lleva el relieve mientras se mueve. Quieto se dibuja siempre con el máximo. */
export interface Nivel {
  /** Tope de píxeles dibujados por cada píxel de pantalla. */
  nitidez: number;
  /** Muestras de la sombra que echan las montañas. */
  pasosSombra: number;
  /** Uno de cada tantos puntos del relieve forma la malla. */
  malla: number;
}

export const NIVELES: readonly Nivel[] = [
  { nitidez: 1.75, pasosSombra: 26, malla: 2 },
  { nitidez: 1.25, pasosSombra: 20, malla: 4 },
  { nitidez: 1, pasosSombra: 14, malla: 4 },
  { nitidez: 0.75, pasosSombra: 10, malla: 4 },
  { nitidez: 0.5, pasosSombra: 6, malla: 8 },
];
/** Sin tarjeta gráfica, ni siquiera quieto conviene pasar de un píxel por píxel. */
export const REPOSO_SOFTWARE: Nivel = { nitidez: 1, pasosSombra: 20, malla: 4 };

/** Milisegundos por cuadro que ya no llegan a 60 por segundo. */
const LENTO = 18;
/** Por debajo de unos 30 por segundo se permite el nivel mínimo, que se nota a la vista. */
const MUY_LENTO = 30;
/** Lo que se aguanta por debajo de ese ritmo, ya en el mínimo, antes de avisar. */
const AGUANTE = 3000;
/** Más que esto no es un cuadro lento: la pestaña estaba oculta. */
const PAUSA = 1000;
const PACIENCIA = 15;

/** ¿Dibuja el procesador en vez de la tarjeta gráfica? Pasa con la aceleración por hardware apagada. */
export const porSoftware = (dibujante: string): boolean => /basic render|swiftshader|llvmpipe|software/i.test(dibujante);

/** Si el equipo no llega, baja el detalle, nunca la fluidez. */
export class Calidad {
  private lentos = 0;
  private sufrido = 0;

  /** Con `fija` no baja nunca: es lo que se pidió. */
  constructor(public nivel = 0, private readonly fija = false) {}

  /** Lleva unos segundos lento y ya no queda detalle que quitar. */
  get agotada(): boolean {
    return this.sufrido >= AGUANTE;
  }

  /** Anota lo que tardó un cuadro en movimiento; `true` si hay que cambiar de nivel. */
  anotar(ms: number): boolean {
    if (ms > PAUSA || this.fija) return false;
    if (this.nivel === NIVELES.length - 1) this.sufrido = ms > MUY_LENTO ? this.sufrido + ms : Math.max(0, this.sufrido - 2 * ms);
    // Cuanto más lento, antes se decide: a 5 cuadros por segundo no se pueden esperar 15
    const peso = ms > 90 ? 5 : ms > 45 ? 3 : 1;
    this.lentos = ms > LENTO ? this.lentos + peso : Math.max(0, this.lentos - 0.5);
    if (this.lentos < PACIENCIA) return false;
    this.lentos = 0;
    const tope = ms > MUY_LENTO ? NIVELES.length - 1 : NIVELES.length - 2;
    const siguiente = Math.max(this.nivel, Math.min(tope, this.nivel + (ms > 90 ? 2 : 1)));
    const cambia = siguiente !== this.nivel;
    this.nivel = siguiente;
    return cambia;
  }
}
