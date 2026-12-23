/**
 * Superficie del agua del tanque: columnas unidas por muelles, como en una cuerda. Es física de juguete, pero
 * conserva el volumen y pierde energía hasta quedarse quieta.
 * Las alturas van en fracciones del alto del tanque y se suman al nivel.
 */
export class Agua {
  readonly alturas: Float32Array;
  private readonly velocidades: Float32Array;
  private meta: number;
  private velocidadNivel = 0;

  constructor(
    public nivel: number,
    readonly columnas = 56,
  ) {
    this.meta = nivel;
    this.alturas = new Float32Array(columnas);
    this.velocidades = new Float32Array(columnas);
  }

  /** Nuevo nivel (0 a 1). Con `yaMismo`, sin movimiento. */
  llenarHasta(nivel: number, yaMismo = false): void {
    this.meta = Math.min(1, Math.max(0, nivel));
    if (!yaMismo) return;
    this.nivel = this.meta;
    this.velocidadNivel = 0;
    this.alturas.fill(0);
    this.velocidades.fill(0);
  }

  /** Un toque: hunde la superficie en `x` (0 a 1) y las ondas salen hacia los lados. */
  golpear(x: number, fuerza = 1): void {
    const centro = Math.min(1, Math.max(0, x)) * (this.columnas - 1);
    for (let i = 0; i < this.columnas; i++) this.velocidades[i] -= fuerza * 0.62 * Math.exp(-(((i - centro) / 3.2) ** 2));
  }

  /** Avanza el tiempo en pasos cortos e iguales: el resultado no depende de los cuadros por segundo. */
  avanzar(segundos: number): void {
    const pasos = Math.min(12, Math.max(1, Math.round(segundos / (1 / 240))));
    for (let p = 0; p < pasos; p++) this.paso(1 / 240);
  }

  private paso(dt: number): void {
    const { alturas: h, velocidades: v, columnas: n } = this;
    this.velocidadNivel += ((this.meta - this.nivel) * 7 - this.velocidadNivel * 4.6) * dt;
    this.nivel += this.velocidadNivel * dt;
    // Al subir, el agua llega con algo de oleaje: entra por un lado
    const empuje = this.velocidadNivel * 0.5;
    for (let i = 0; i < n; i++) {
      const izquierda = i === 0 ? 0 : h[i - 1] - h[i];
      const derecha = i === n - 1 ? 0 : h[i + 1] - h[i];
      const tension = (izquierda + derecha) * 5200;
      v[i] += (tension - h[i] * 26 - v[i] * 1.55 + empuje * Math.cos((i / (n - 1)) * Math.PI) * 6) * dt;
    }
    let media = 0;
    for (let i = 0; i < n; i++) media += h[i] += v[i] * dt;
    media /= n; // el volumen no cambia por moverse
    for (let i = 0; i < n; i++) h[i] -= media;
  }

  /** ¿Ya no se nota ningún movimiento? */
  get quieta(): boolean {
    if (Math.abs(this.meta - this.nivel) > 0.0006 || Math.abs(this.velocidadNivel) > 0.002) return false;
    for (let i = 0; i < this.columnas; i++) {
      if (Math.abs(this.velocidades[i]) > 0.006 || Math.abs(this.alturas[i]) > 0.0012) return false;
    }
    return true;
  }

  /** Altura de la superficie en `x` (0 a 1), entre columnas. */
  en(x: number): number {
    const p = Math.min(1, Math.max(0, x)) * (this.columnas - 1);
    const i = Math.floor(p);
    const a = this.alturas[i];
    return a + ((this.alturas[i + 1] ?? a) - a) * (p - i);
  }
}
