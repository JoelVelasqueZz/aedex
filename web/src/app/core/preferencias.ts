import { DOCUMENT, Injectable, effect, inject, signal } from '@angular/core';
import type { Capa } from '../features/mapa/tipos';

export const SEVERIDADES = ['CRITICA', 'ALTA', 'MEDIA', 'BAJA'] as const;
export type SeveridadAlerta = (typeof SEVERIDADES)[number];

export const GRAFICOS = ['auto', 'alta', 'ligero'] as const;
export type ModoGraficos = (typeof GRAFICOS)[number];

export interface Ajustes {
  texto: 'normal' | 'grande';
  densidad: 'comoda' | 'compacta';
  sinAnimaciones: boolean;
  /** 3D: según el equipo, siempre al máximo o nunca. */
  graficos: ModoGraficos;
  /** Ya se avisó en este equipo de que el 3D va lento. */
  avisoGraficos: boolean;
  mapaBase: 'tema' | 'claro' | 'oscuro';
  canton: string;
  capas: Record<Capa, boolean>;
  distancia: 'm' | 'km';
  area: 'km2' | 'ha';
  sonido: boolean;
  severidades: SeveridadAlerta[];
  /** El panel de Capas se abre solo en la primera visita al mapa. */
  mapaVisto: boolean;
}

export const POR_DEFECTO: Ajustes = {
  texto: 'normal',
  densidad: 'comoda',
  sinAnimaciones: false,
  graficos: 'auto',
  avisoGraficos: false,
  mapaBase: 'tema',
  canton: 'el-oro',
  capas: { barrios: true, focos: true, ovitrampas: true, viviendas: false },
  distancia: 'm',
  area: 'km2',
  sonido: false,
  severidades: [...SEVERIDADES],
  mapaVisto: false,
};

/** public/tema-inicial.js lee esta clave antes del primer pintado. */
export const CLAVE_PREFERENCIAS = 'vt-panel-preferencias';

const uno = <T>(valor: unknown, validos: readonly T[], defecto: T): T => (validos.includes(valor as T) ? (valor as T) : defecto);
const si = (valor: unknown, defecto: boolean) => (typeof valor === 'boolean' ? valor : defecto);

/** Lo guardado puede estar viejo o manipulado: solo pasan claves y valores conocidos. */
export function leer(crudo: string | null): Ajustes {
  let g: any = null;
  try {
    g = JSON.parse(crudo ?? 'null');
  } catch {
    // ilegible: valores por defecto
  }
  if (!g || typeof g !== 'object') return POR_DEFECTO;
  const d = POR_DEFECTO;
  return {
    texto: uno(g.texto, ['normal', 'grande'] as const, d.texto),
    densidad: uno(g.densidad, ['comoda', 'compacta'] as const, d.densidad),
    sinAnimaciones: si(g.sinAnimaciones, d.sinAnimaciones),
    graficos: uno(g.graficos, GRAFICOS, d.graficos),
    avisoGraficos: si(g.avisoGraficos, d.avisoGraficos),
    mapaBase: uno(g.mapaBase, ['tema', 'claro', 'oscuro'] as const, d.mapaBase),
    canton: typeof g.canton === 'string' ? g.canton : d.canton,
    capas: Object.fromEntries(Object.entries(d.capas).map(([k, v]) => [k, si(g.capas?.[k], v)])) as Record<Capa, boolean>,
    distancia: uno(g.distancia, ['m', 'km'] as const, d.distancia),
    area: uno(g.area, ['km2', 'ha'] as const, d.area),
    sonido: si(g.sonido, d.sonido),
    mapaVisto: si(g.mapaVisto, d.mapaVisto),
    severidades: Array.isArray(g.severidades) ? SEVERIDADES.filter((s) => g.severidades.includes(s)) : d.severidades,
  };
}

/** Preferencias de este navegador. Nunca guarda la sesión ni el token. */
@Injectable({ providedIn: 'root' })
export class Preferencias {
  private readonly raiz = inject(DOCUMENT).documentElement;
  private readonly actual = signal(leer(localStorage.getItem(CLAVE_PREFERENCIAS)));
  readonly valor = this.actual.asReadonly();

  constructor() {
    effect(() => {
      const p = this.actual();
      this.raiz.classList.toggle('texto-grande', p.texto === 'grande');
      this.raiz.classList.toggle('compacta', p.densidad === 'compacta');
      this.raiz.classList.toggle('sin-animaciones', p.sinAnimaciones);
    });
  }

  cambiar(cambio: Partial<Ajustes>): void {
    this.actual.update((p) => ({ ...p, ...cambio }));
    localStorage.setItem(CLAVE_PREFERENCIAS, JSON.stringify(this.actual()));
  }
}
