import { Injectable, computed, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { esTemporadaDeLluvias } from '../core/semaforo';

export interface ItemPatio {
  id: string;
  texto: string;
}

const BASE: ItemPatio[] = [
  { id: 'tanques', texto: 'Tapa bien los tanques y lava sus paredes con cepillo.' },
  { id: 'floreros', texto: 'Vacía floreros, platos de macetas y bebederos.' },
  { id: 'bajo-techo', texto: 'Guarda bajo techo botellas, baldes y llantas, o desecha lo que no uses.' },
  { id: 'canaletas', texto: 'Limpia las canaletas para que el agua corra.' },
];

/** La lista de la semana: la de siempre, más lo que pide la temporada. */
export function itemsDe(hoy: Date, elNino: boolean): ItemPatio[] {
  const lista = [...BASE];
  if (esTemporadaDeLluvias(hoy)) {
    lista.push({ id: 'lluvia', texto: 'Después de cada lluvia, vacía lo que se haya llenado: tapas, platos, juguetes y llantas.' });
  }
  if (elNino) {
    lista.push({ id: 'nino', texto: 'Con El Niño fuerte, revisa también a mitad de semana, no solo una vez.' });
  }
  return lista;
}

/** Las semanas epidemiológicas empiezan en domingo. Devuelve ese domingo, a medianoche. */
export function inicioDeSemana(fecha: Date): Date {
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), fecha.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

const dia = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const claveSemana = (fecha: Date): string => dia(inicioDeSemana(fecha));

export interface Insignia {
  id: string;
  texto: string;
  ganada: boolean;
}

/** Cuántas semanas seguidas, hasta hoy, se completó la lista. La semana en curso no corta la racha. */
export function semanasSeguidas(completas: ReadonlySet<string>, hoy: Date): number {
  let d = inicioDeSemana(hoy);
  if (!completas.has(dia(d))) d.setDate(d.getDate() - 7);
  let n = 0;
  while (completas.has(dia(d))) {
    n++;
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() - 7);
  }
  return n;
}

/** Reconocimientos por constancia: solo del propio teléfono, sin tablas ni comparaciones con nadie. */
export function insigniasDe(total: number, seguidas: number): Insignia[] {
  return [
    { id: 'primera', texto: 'Primera revisión completa', ganada: total >= 1 },
    { id: 'cuatro', texto: 'Cuatro semanas seguidas', ganada: seguidas >= 4 },
    { id: 'doce', texto: 'Doce semanas seguidas', ganada: seguidas >= 12 },
  ];
}

interface Guardado {
  /** Lo marcado en cada semana (clave: el domingo en que empieza). */
  marcas: Record<string, string[]>;
  /** Semanas con la lista completa. */
  completas: string[];
}

const CLAVE = 'patio';
const CLAVE_INSIGNIAS = 'insignias-visibles';
const MAXIMO_SEMANAS = 30;

/** La lista del patio de esta semana. Todo queda en el teléfono. */
@Injectable({ providedIn: 'root' })
export class Patio {
  private readonly guardado = signal<Guardado>({ marcas: {}, completas: [] });
  private hoy = new Date();
  private items: ItemPatio[] = itemsDe(this.hoy, false);
  private readonly version = signal(0);
  private readonly visibles = signal(true);
  /** Las insignias se pueden ocultar: son solo para quien las quiera ver. */
  readonly insigniasVisibles = this.visibles.asReadonly();

  readonly marcados = computed(() => new Set(this.guardado().marcas[claveSemana(this.hoy)] ?? []));
  readonly lista = computed(() => (this.version(), this.items));
  readonly hechos = computed(() => this.lista().filter((i) => this.marcados().has(i.id)).length);
  readonly completa = computed(() => this.lista().length > 0 && this.hechos() === this.lista().length);
  readonly seguidas = computed(() => semanasSeguidas(new Set(this.guardado().completas), this.hoy));
  readonly insignias = computed(() => insigniasDe(this.guardado().completas.length, this.seguidas()));

  async cargar(hoy: Date = new Date(), elNino = false): Promise<void> {
    this.hoy = hoy;
    this.items = itemsDe(hoy, elNino);
    this.version.update((v) => v + 1);
    try {
      const g = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null') as Guardado | null;
      if (g && typeof g === 'object' && g.marcas && Array.isArray(g.completas)) this.guardado.set(g);
    } catch {
      // lo guardado no sirve: se empieza de cero
    }
    this.visibles.set((await Preferences.get({ key: CLAVE_INSIGNIAS })).value !== 'false');
  }

  /** Lo que se exporta de «Mi patio»: la lista de esta semana con lo marcado. */
  resumen(): { semana: string; completa: boolean; semanasCompletas: number; items: { id: string; texto: string; hecho: boolean }[] } {
    const marcados = this.marcados();
    return {
      semana: claveSemana(this.hoy),
      completa: this.completa(),
      semanasCompletas: this.guardado().completas.length,
      items: this.lista().map((i) => ({ id: i.id, texto: i.texto, hecho: marcados.has(i.id) })),
    };
  }

  async verInsignias(ver: boolean): Promise<void> {
    this.visibles.set(ver);
    await Preferences.set({ key: CLAVE_INSIGNIAS, value: String(ver) });
  }

  async alternar(id: string): Promise<void> {
    const clave = claveSemana(this.hoy);
    const actual = new Set(this.guardado().marcas[clave] ?? []);
    if (!actual.delete(id)) actual.add(id);
    const marcas = { ...this.guardado().marcas, [clave]: [...actual] };
    const completa = this.items.every((i) => actual.has(i.id));
    const completas = new Set(this.guardado().completas);
    if (completa) completas.add(clave);
    else completas.delete(clave);
    const recientes = Object.keys(marcas).sort().slice(-MAXIMO_SEMANAS);
    const g: Guardado = {
      marcas: Object.fromEntries(recientes.map((k) => [k, marcas[k]])),
      completas: [...completas].sort(),
    };
    this.guardado.set(g);
    await Preferences.set({ key: CLAVE, value: JSON.stringify(g) });
  }
}
