import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import type { NivelSemaforo } from '../ui/semaforo';
import { urlApi } from './api';
import { codigoError } from './mensajes';
import { diasEntreSemanas, inicioDeSemana, semanaDe } from './semana';

const CLAVE = 'semaforo-ultimo';
const NIVELES: Record<string, NivelSemaforo> = { VERDE: 'verde', AMARILLO: 'amarillo', NARANJA: 'naranja', ROJO: 'rojo' };

/** Una razón del color, ya sin números sueltos: el texto lo compone la app. */
export type Razon =
  | { codigo: 'CASOS'; casos: number; p75: number; p90: number }
  | { codigo: 'TENDENCIA'; tendencia: 'SUBE' | 'BAJA' | 'ESTABLE' }
  | { codigo: 'PRELIMINAR' };

export interface Semaforo {
  nivel: NivelSemaforo;
  anio: number;
  semana: number;
  fechaInicio: string;
  preliminar: boolean;
  desactualizado: boolean;
  razones: Razon[];
  /** Casos por semana en las próximas semanas: una estimación, nunca un dato. */
  rango: { inferior: number; superior: number; semanas: number } | null;
  /** Promedio esperado por semana, si el servicio lo manda: es la cifra central, el rango va después. */
  esperado: number | null;
  /** Última semana que cubre la estimación, `AAAA-SS`. */
  previstoHasta: string | null;
  /** Los días que cubre la estimación, «6 dic al 2 ene»; vacío si el servicio no dice de qué semanas es. */
  diasPrevistos: string;
  /** De qué semanas es el rango, en orden. */
  semanasPrevistas: number[];
  /** De esas, las que quedan lejos del último dato publicado: son menos seguras. */
  semanasLejanas: number[];
  /** Nivel del panel de supervisión, que mide otra cosa. */
  nivelPanel: string | null;
  datosHasta: string;
}

/**
 * Desde la cuarta semana después del último dato publicado la estimación es menos segura (docs/fase5).
 * El servicio no manda la distancia: se calcula con las fechas.
 */
const SEMANAS_DE_LEJANIA = 4;

const numero = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const texto = (v: unknown): string => (typeof v === 'string' ? v.slice(0, 40) : '');

/** Lee la respuesta con desconfianza: lo que no encaja se descarta, nunca se pinta un color inventado. */
export function interpretarSemaforo(crudo: unknown): Semaforo | null {
  if (!crudo || typeof crudo !== 'object') return null;
  const r = crudo as Record<string, unknown>;
  const nivel = NIVELES[String(r['nivel'])];
  const anio = numero(r['anio']);
  const semana = numero(r['semana']);
  if (!nivel || anio === null || semana === null) return null;

  const razones: Razon[] = [];
  let esperado: number | null = null;
  for (const x of Array.isArray(r['razones']) ? r['razones'] : []) {
    const z = (x ?? {}) as Record<string, unknown>;
    const [casos, p75, p90] = [numero(z['casos']), numero(z['p75']), numero(z['p90'])];
    if (z['codigo'] === 'CASOS_VS_HABITUAL' && casos !== null && p75 !== null && p90 !== null) {
      razones.push({ codigo: 'CASOS', casos, p75, p90 });
    } else if (z['codigo'] === 'TENDENCIA' && ['SUBE', 'BAJA', 'ESTABLE'].includes(String(z['tendencia']))) {
      razones.push({ codigo: 'TENDENCIA', tendencia: z['tendencia'] as 'SUBE' });
      esperado = numero(z['promedioPrevisto']);
    } else if (z['codigo'] === 'PRELIMINAR') {
      razones.push({ codigo: 'PRELIMINAR' });
    }
  }

  const previstas = (Array.isArray(r['pronostico']) ? r['pronostico'] : [])
    .map((x) => x as Record<string, unknown>)
    .filter((x) => numero(x?.['inferior']) !== null && numero(x?.['superior']) !== null);
  const rango = previstas.length
    ? {
        inferior: Math.max(0, Math.round(Math.min(...previstas.map((x) => x['inferior'] as number)))),
        superior: Math.round(Math.max(...previstas.map((x) => x['superior'] as number))),
        semanas: previstas.length,
      }
    : null;

  // El servicio lo manda como {anio, semana, fechaInicio}; se guarda solo la fecha
  const datosHasta = texto(typeof r['datosHasta'] === 'object' && r['datosHasta'] ? (r['datosHasta'] as Record<string, unknown>)['fechaInicio'] : r['datosHasta']);
  const lejana = Date.parse(datosHasta.slice(0, 10)) + SEMANAS_DE_LEJANIA * 7 * 86_400_000;
  const semanasLejanas = previstas.flatMap((x) => {
    const [a, s] = [numero(x['anio']), numero(x['semana'])];
    return a !== null && s !== null && inicioDeSemana(a, s) >= lejana ? [s] : [];
  });

  // Un promedio fuera de su propio rango no se enseña
  if (!rango || esperado === null || esperado < rango.inferior || esperado > rango.superior) esperado = null;
  const hasta = previstas.at(-1);
  const [anioDesde, semanaDesde] = [numero(previstas[0]?.['anio']), numero(previstas[0]?.['semana'])];
  const [anioHasta, semanaHasta] = [numero(hasta?.['anio']), numero(hasta?.['semana'])];

  return {
    nivel,
    anio,
    semana,
    fechaInicio: texto(r['fechaInicio']),
    preliminar: r['preliminar'] === true,
    desactualizado: r['desactualizado'] === true,
    razones,
    rango,
    esperado,
    previstoHasta: anioHasta && semanaHasta ? `${anioHasta}-${String(semanaHasta).padStart(2, '0')}` : null,
    diasPrevistos: anioDesde && semanaDesde && anioHasta && semanaHasta ? diasEntreSemanas([anioDesde, semanaDesde], [anioHasta, semanaHasta]) : '',
    semanasPrevistas: previstas.map((x) => numero(x['semana'])).filter((n) => n !== null),
    semanasLejanas,
    nivelPanel: texto(r['nivelPanel']) || null,
    datosHasta,
  };
}

export interface RazonVista {
  icono: string;
  texto: string;
}

const entero = (n: number) => Math.round(n).toLocaleString('es-EC');

/** La estimación ya no cubre ninguna semana de hoy en adelante. */
export const estimacionVencida = (s: Semaforo, hoy: Date = new Date()): boolean => !!s.previstoHasta && s.previstoHasta < semanaDe(hoy);

/** Las 2 o 3 razones del color, en palabras de la gente. Sin diagnóstico y sin alarma. */
export function textosRazones(s: Semaforo, hoy: Date = new Date()): RazonVista[] {
  const lista: RazonVista[] = [];
  for (const r of s.razones) {
    if (r.codigo === 'CASOS') {
      const marca = `Se notificaron ${entero(r.casos)} casos en la provincia esta semana.`;
      lista.push({
        icono: 'analytics-outline',
        texto:
          r.casos <= r.p75
            ? `${marca} Es lo habitual para esta época del año.`
            : r.casos <= r.p90
              ? `${marca} Es más de lo habitual para esta época del año.`
              : `${marca} Supera lo que se vio en la misma semana de años anteriores.`,
      });
    } else if (r.codigo === 'TENDENCIA' && !estimacionVencida(s, hoy)) {
      const cuando = s.semanasPrevistas.length === 1 ? 'en la última semana estimada' : 'en las próximas semanas';
      const frases = {
        SUBE: `Se espera que los casos suban ${cuando}.`,
        BAJA: `Se espera que los casos bajen ${cuando}.`,
        ESTABLE: `Se espera que los casos se mantengan ${cuando}.`,
      };
      lista.push({ icono: r.tendencia === 'SUBE' ? 'trending-up-outline' : r.tendencia === 'BAJA' ? 'trending-down-outline' : 'remove-outline', texto: frases[r.tendencia] });
    }
  }
  if (esTemporadaDeLluvias(hoy)) {
    lista.push({ icono: 'rainy-outline', texto: 'Es temporada de lluvias: el agua se acumula con más facilidad en patios y recipientes.' });
  }
  return lista.slice(0, 3);
}

/**
 * De qué parte la estimación de las próximas semanas: solo de casos confirmados. Los preliminares cuentan para el
 * nivel de la semana, pero el cálculo no los usa (servicios/ms7-ml, última semana confirmada).
 */
export function textoIncertidumbre(s: Semaforo): string {
  return s.preliminar || s.razones.some((r) => r.codigo === 'PRELIMINAR')
    ? 'Se calcula con los casos ya confirmados por el Ministerio de Salud Pública, sin los datos preliminares: por eso puede quedar por debajo de los casos ya notificados. Puede cambiar.'
    : 'Se calcula con los casos ya confirmados por el Ministerio de Salud Pública y puede cambiar.';
}

/** El aviso de que la estimación llega lejos del último dato; vacío si ninguna de sus semanas lo está. */
export const textoLejania = (s: Semaforo): string =>
  s.semanasLejanas.length ? 'Esta estimación es menos segura: está lejos del último dato del Ministerio.' : '';

/** Enero a mayo, la época de lluvias de la costa. */
export const esTemporadaDeLluvias = (fecha: Date): boolean => fecha.getMonth() <= 4;

export const textoEsperado = (s: Semaforo): string | null =>
  s.esperado === null || !s.rango ? null : `Cerca de ${entero(s.esperado)} casos por semana en la provincia.`;

export const textoRango = (s: Semaforo): string | null =>
  s.rango
    ? s.rango.inferior === s.rango.superior
      ? `Cerca de ${entero(s.rango.superior)} casos por semana en la provincia.`
      : `Entre ${entero(s.rango.inferior)} y ${entero(s.rango.superior)} casos por semana en la provincia.`
    : null;

/** Con qué se compara este color; el nivel del panel de supervisión mide otra cosa. */
export const NOTA_COLOR =
  'Con los casos de la misma época en años anteriores. No es el nivel de riesgo que usa el equipo de supervisión: ese estima los casos que vienen y los compara con los de otras provincias, así que pueden no coincidir.';

export type EstadoSemaforo = 'cargando' | 'listo' | 'sin-datos' | 'sin-modelo' | 'error';

interface Guardado {
  /** La respuesta tal como llegó: al leerla de nuevo pasa por la misma validación. */
  crudo: unknown;
  guardadoEn: string;
}

/** Trae el semáforo de la provincia. Sin señal se queda con el último visto y dice de cuándo es. */
@Injectable({ providedIn: 'root' })
export class SemaforoServicio {
  private readonly http = inject(HttpClient);
  readonly estado = signal<EstadoSemaforo>('cargando');
  readonly datos = signal<Semaforo | null>(null);
  /** Cuándo se bajó lo que se está mostrando; solo hay valor si no es de ahora. */
  readonly visto = signal<Date | null>(null);
  /** Código corto del último fallo, para decirlo por teléfono. */
  readonly codigo = signal('');
  readonly sinConexion = computed(() => this.estado() === 'error' && !!this.datos());

  async cargar(): Promise<void> {
    if (!this.datos()) await this.leerGuardado();
    if (!this.datos()) this.estado.set('cargando');
    try {
      const url = `${urlApi()}/api/ml/semaforo?provincia=EL_ORO`;
      const crudo = await firstValueFrom(this.http.get<unknown>(url).pipe(timeout(10_000)));
      const s = interpretarSemaforo(crudo);
      if (!s || s.desactualizado) {
        this.datos.set(null);
        this.visto.set(null);
        this.estado.set('sin-datos');
        return;
      }
      this.datos.set(s);
      this.visto.set(null);
      this.codigo.set('');
      this.estado.set('listo');
      await Preferences.set({ key: CLAVE, value: JSON.stringify({ crudo, guardadoEn: new Date().toISOString() } satisfies Guardado) });
    } catch (e) {
      const codigo = e instanceof HttpErrorResponse ? e.status : 0;
      this.codigo.set(codigoError(e));
      if (codigo === 503) return this.estado.set('sin-modelo'); // el modelo aún no calcula el semáforo
      if (codigo === 404) return this.estado.set('sin-datos');
      this.estado.set('error');
    }
  }

  private async leerGuardado(): Promise<void> {
    try {
      const g = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null') as Guardado | null;
      const s = g && interpretarSemaforo(g.crudo);
      const cuando = g ? new Date(g.guardadoEn) : null;
      if (s && cuando && !Number.isNaN(cuando.getTime())) {
        this.datos.set(s);
        this.visto.set(cuando);
      }
    } catch {
      // lo guardado no sirve: se ignora
    }
  }
}
