import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from './api';
import { Demo } from './demo/demo';
import { Sesion } from './sesion';
import { Trampa } from './trampas';

export interface Urbana {
  codigo: string;
  etiqueta: string;
  nota?: string;
}
export interface Parroquia {
  codigo: string;
  /** Ya trae el cantón cuando el nombre se repite: «Bellamaría (Balsas)». */
  etiqueta: string;
  canton: string;
  cabecera: boolean;
  /** Subdivisión de la cabecera: sus ovitrampas ya cuentan en ella. */
  urbanas: Urbana[];
}
export interface ListaParroquias {
  fuentes: { oficiales: { fuente: string; licencia: string; edicion: string }; urbanas: { fuente: string; licencia: string } | null };
  parroquias: Parroquia[];
}
/** Contorno simplificado, solo para dibujar. */
export interface Contorno {
  type: 'Feature';
  id: string;
  geometry: { type: string; coordinates: unknown };
  properties: { capa: 'oficial' | 'urbana'; canton: string };
}

export const TEXTO_CABECERA =
  'Cada cabecera cantonal incluye sus parroquias urbanas (por ejemplo, Puerto Bolívar en Machala y Hualtaco en Huaquillas).';

export const enParroquia = (codigo: string, t: Pick<Trampa, 'parroquia_id' | 'urbana_id'>): boolean =>
  t.parroquia_id === codigo || t.urbana_id === codigo;

/** De quién es cada límite: son dos fuentes distintas y se dicen por separado. */
export function textoFuentes({ oficiales: o, urbanas: u }: ListaParroquias['fuentes']): string {
  const base = `Límites oficiales: ${o.fuente}, ${o.edicion}, ${o.licencia}, simplificados para dibujar.`;
  return u ? `${base} Parroquias urbanas: ${u.fuente} (licencia: ${u.licencia}).` : base;
}

const CLAVE = 'parroquias';
/** Las que tiene asignadas cada cuenta: `asignadas:<usuario>`. */
export const CLAVE_ASIGNADAS = 'asignadas:';
const sonCodigos = (x: unknown): x is string[] => Array.isArray(x) && x.every((c) => typeof c === 'string');
const esLista = (x: any): x is ListaParroquias => Array.isArray(x?.parroquias) && !!x.fuentes?.oficiales;

/** Parroquias de El Oro para el trabajo de campo. La lista se guarda para filtrar sin señal. */
@Injectable({ providedIn: 'root' })
export class Parroquias {
  private readonly http = inject(HttpClient);
  private readonly demo = inject(Demo);
  private readonly sesion = inject(Sesion);

  readonly datos = signal<ListaParroquias | null>(null);
  readonly contornos = signal<Contorno[]>([]);
  /** La que se eligió para trabajar, en «Hoy» y en el mapa. No se guarda: al abrir la app se ven las suyas. */
  readonly elegida = signal('');
  private readonly guardadas = signal<{ usuario: string; codigos: string[] } | null>(null);
  /** Quién pidió «Ver todas»: otra cuenta en el mismo teléfono empieza con las suyas. */
  private readonly todasPara = signal('');
  /** Solo al técnico se le asignan parroquias; supervisión ve todas. */
  private readonly tecnico = computed(() => {
    const u = this.sesion.usuario();
    return u?.rol === 'TECNICO' && !this.demo.datos() ? u.id : '';
  });
  /** null: no se sabe, o no le corresponde. */
  readonly asignadas = computed(() => {
    const g = this.guardadas();
    return g && g.usuario === this.tecnico() ? g.codigos : null;
  });
  /** Se están viendo «Mis parroquias». */
  readonly mias = computed(() => !!this.asignadas()?.length && !this.elegida() && this.todasPara() !== this.tecnico());
  /** Se ve solo una parte de la ruta: las suyas o una parroquia. */
  readonly parcial = computed(() => this.mias() || !!this.elegida());
  readonly fuentes = computed(() => this.datos()?.fuentes ?? null);
  readonly nombre = computed(() => this.etiqueta(this.elegida()));
  private alDia = false;

  etiqueta(codigo: string | undefined): string {
    const todas = this.datos()?.parroquias.flatMap((p) => [p, ...p.urbanas]) ?? [];
    return todas.find((p) => p.codigo === codigo)?.etiqueta ?? '';
  }

  verMias(): void {
    this.elegida.set('');
    this.todasPara.set('');
  }

  verTodas(): void {
    this.elegida.set('');
    this.todasPara.set(this.tecnico());
  }

  /** Lo que toca ver de la ruta. Una recién instalada aún no tiene parroquia calculada: sale con las suyas. */
  deRuta(lista: Trampa[]): Trampa[] {
    const codigo = this.elegida();
    if (codigo) return lista.filter((t) => enParroquia(codigo, t));
    if (!this.mias()) return lista;
    const mias = this.asignadas()!;
    return lista.filter((t) => !t.parroquia_id || mias.some((c) => enParroquia(c, t)));
  }

  /** Las parroquias del técnico: la copia del teléfono al momento y, si hay señal, las de ahora. */
  async cargarMias(): Promise<void> {
    const usuario = this.tecnico();
    if (!usuario) return;
    const key = CLAVE_ASIGNADAS + usuario;
    if (this.guardadas()?.usuario !== usuario) {
      try {
        const copia: unknown = JSON.parse((await Preferences.get({ key })).value ?? 'null');
        if (sonCodigos(copia)) this.guardadas.set({ usuario, codigos: copia });
      } catch {
        // la copia no sirve: se espera a la del servidor
      }
    }
    try {
      const { parroquias } = await firstValueFrom(this.http.get<{ parroquias: unknown }>(`${urlApi()}/api/asignaciones/mias`).pipe(timeout(8000)));
      if (!sonCodigos(parroquias)) return;
      this.guardadas.set({ usuario, codigos: parroquias });
      await Preferences.set({ key, value: JSON.stringify(parroquias) });
    } catch {
      // sin señal o con un servidor anterior: se queda lo último que se supo
    }
  }

  delCanton = (canton: string): Parroquia[] => this.datos()?.parroquias.filter((p) => p.canton === canton) ?? [];

  async cargar(): Promise<void> {
    if (this.alDia || this.demo.datos()) return;
    try {
      const r = await firstValueFrom(this.http.get<unknown>(`${urlApi()}/api/parroquias`).pipe(timeout(10_000)));
      if (!esLista(r)) throw new Error('respuesta inesperada');
      this.datos.set(r);
      this.alDia = true;
      await Preferences.set({ key: CLAVE, value: JSON.stringify(r) });
    } catch {
      if (!this.datos()) await this.leerCopia();
    }
  }

  /** Solo para el mapa, que ya necesita señal: no se guardan. Si fallan, el mapa se ve sin ellos. */
  async cargarContornos(): Promise<void> {
    if (this.contornos().length || this.demo.datos()) return;
    try {
      const r = await firstValueFrom(this.http.get<{ features?: Contorno[] }>(`${urlApi()}/api/parroquias/geojson`).pipe(timeout(15_000)));
      if (Array.isArray(r?.features)) this.contornos.set(r.features);
    } catch {
      // se vuelve a intentar al entrar otra vez en el mapa
    }
  }

  private async leerCopia(): Promise<void> {
    try {
      const copia: unknown = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null');
      if (esLista(copia)) this.datos.set(copia);
    } catch {
      // la copia no sirve: el filtro no aparece
    }
  }
}
