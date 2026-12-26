import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Preferences } from '@capacitor/preferences';
import { firstValueFrom, timeout } from 'rxjs';
import type { NivelSemaforo } from '../ui/semaforo';
import { urlApi } from './api';
import { codigoError } from './mensajes';
import { diasEntreSemanas, diasEnPalabras, inicioDeSemana, semanaDe } from './semana';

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
  /** Promedio de las últimas semanas confirmadas: con esto se decide si la estimación sube o baja. */
  reciente: number | null;
  /** Última semana que cubre la estimación, `AAAA-SS`. */
  previstoHasta: string | null;
  /** Los días que cubre la estimación, «6 dic al 2 ene»; vacío si el servicio no dice de qué semanas es. */
  diasPrevistos: string;
  /** Lo mismo para leerlo en una frase: «20 de diciembre al 16 de enero». */
  fechasPrevistas: string;
  /** El último día que cubre: «16 de enero». */
  ultimoDiaPrevisto: string;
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
  let reciente: number | null = null;
  for (const x of Array.isArray(r['razones']) ? r['razones'] : []) {
    const z = (x ?? {}) as Record<string, unknown>;
    const [casos, p75, p90] = [numero(z['casos']), numero(z['p75']), numero(z['p90'])];
    if (z['codigo'] === 'CASOS_VS_HABITUAL' && casos !== null && p75 !== null && p90 !== null) {
      razones.push({ codigo: 'CASOS', casos, p75, p90 });
    } else if (z['codigo'] === 'TENDENCIA' && ['SUBE', 'BAJA', 'ESTABLE'].includes(String(z['tendencia']))) {
      razones.push({ codigo: 'TENDENCIA', tendencia: z['tendencia'] as 'SUBE' });
      esperado = numero(z['promedioPrevisto']);
      reciente = numero(z['promedioReciente']);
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

  const fechasPrevistas =
    anioDesde && semanaDesde && anioHasta && semanaHasta ? diasEnPalabras(inicioDeSemana(anioDesde, semanaDesde), inicioDeSemana(anioHasta, semanaHasta) + 6 * 86_400_000) : '';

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
    reciente,
    previstoHasta: anioHasta && semanaHasta ? `${anioHasta}-${String(semanaHasta).padStart(2, '0')}` : null,
    diasPrevistos: anioDesde && semanaDesde && anioHasta && semanaHasta ? diasEntreSemanas([anioDesde, semanaDesde], [anioHasta, semanaHasta]) : '',
    fechasPrevistas,
    ultimoDiaPrevisto: fechasPrevistas.split(' al ')[1] ?? '',
    semanasPrevistas: previstas.map((x) => numero(x['semana'])).filter((n) => n !== null),
    semanasLejanas,
    nivelPanel: texto(r['nivelPanel']) || null,
    datosHasta,
  };
}

export interface RazonVista {
  codigo: 'CASOS' | 'FUTURO' | 'LLUVIAS';
  icono: string;
  texto: string;
}

const entero = (n: number) => Math.round(n).toLocaleString('es-EC');

/** La estimación ya no cubre ninguna semana de hoy en adelante. */
export const estimacionVencida = (s: Semaforo, hoy: Date = new Date()): boolean => !!s.previstoHasta && s.previstoHasta < semanaDe(hoy);

const casosDe = (s: Semaforo) => s.razones.find((r) => r.codigo === 'CASOS');

/** El último dato publicado, con sus fechas: «106 casos» y «en El Oro, del 6 al 12 de diciembre». */
export function textoDato(s: Semaforo): { casos: string; cuando: string } {
  const casos = casosDe(s)?.casos;
  const inicio = inicioDeSemana(s.anio, s.semana);
  return {
    casos: casos === undefined ? '' : `${entero(casos)} ${casos === 1 ? 'caso' : 'casos'}`,
    cuando: `en El Oro, del ${diasEnPalabras(inicio, inicio + 6 * 86_400_000)}`,
  };
}

/** La diferencia que ya cuenta como cambio, la misma del servicio: 15 % y 3 casos por semana. */
const parecidos = (a: number, b: number): boolean => Math.abs(a - b) < Math.max(0.15 * b, 3);

/**
 * Qué se espera, en una frase y sin números. La tendencia se calcula contra las semanas confirmadas, no contra el
 * último dato: si lo que se estima no cuadra con ese dato, no se dice que suben o bajan. Vacía si no está claro.
 */
export function fraseFuturo(s: Semaforo, hoy: Date = new Date()): string {
  const tendencia = s.razones.find((r) => r.codigo === 'TENDENCIA')?.tendencia;
  if (!tendencia || estimacionVencida(s, hoy)) return '';
  const cuando = s.semanasPrevistas.length === 1 ? 'en la última semana estimada' : 'en las próximas semanas';
  const frases = {
    SUBE: `Se espera que los casos suban ${cuando}.`,
    BAJA: `Se espera que los casos bajen ${cuando}.`,
    ESTABLE: `Se espera que los casos se mantengan ${cuando}.`,
  };
  const dato = casosDe(s);
  if (!dato || s.esperado === null) return frases[tendencia];
  if (tendencia === 'SUBE' && s.esperado > dato.casos) return frases.SUBE;
  if (tendencia === 'BAJA' && s.esperado < dato.casos) return frases.BAJA;
  if (tendencia === 'ESTABLE' && parecidos(s.esperado, dato.casos)) return frases.ESTABLE;
  return (s.nivel === 'naranja' || s.nivel === 'rojo') && s.esperado > dato.p90 ? `Se espera que los casos sigan altos ${cuando}.` : '';
}

/** Las 2 o 3 razones del color, en palabras de la gente. Sin diagnóstico y sin alarma. */
export function textosRazones(s: Semaforo, hoy: Date = new Date()): RazonVista[] {
  const lista: RazonVista[] = [];
  for (const r of s.razones) {
    if (r.codigo === 'CASOS') {
      lista.push({
        codigo: 'CASOS',
        icono: 'analytics-outline',
        texto:
          r.casos <= r.p75
            ? 'El último dato es el normal para esta época del año.'
            : r.casos <= r.p90
              ? 'El último dato es más alto de lo normal para esta época del año.'
              : 'El último dato supera lo que se vio en las mismas fechas de años anteriores.',
      });
    } else if (r.codigo === 'TENDENCIA' && fraseFuturo(s, hoy)) {
      lista.push({ codigo: 'FUTURO', icono: 'calendar-outline', texto: fraseFuturo(s, hoy) });
    }
  }
  if (esTemporadaDeLluvias(hoy)) {
    lista.push({ codigo: 'LLUVIAS', icono: 'rainy-outline', texto: 'Es temporada de lluvias: el agua se acumula con más facilidad en patios y recipientes.' });
  }
  return lista.slice(0, 3);
}

/**
 * De qué parte la estimación de las próximas semanas: solo de casos confirmados. Los preliminares cuentan para el
 * nivel de la semana, pero el cálculo no los usa (servicios/ms7-ml, última semana confirmada).
 */
export function textoIncertidumbre(s: Semaforo): string {
  return s.preliminar || s.razones.some((r) => r.codigo === 'PRELIMINAR')
    ? 'Se calcula solo con los casos que el Ministerio de Salud Pública ya confirmó. Por eso puede quedar por debajo del último dato, que todavía no está confirmado. Puede cambiar.'
    : 'Se calcula con los casos ya confirmados por el Ministerio de Salud Pública y puede cambiar.';
}

/** El aviso de que la estimación llega lejos del último dato; vacío si ninguna de sus semanas lo está. */
export const textoLejania = (s: Semaforo): string =>
  s.semanasLejanas.length ? 'Esta estimación es menos segura: está lejos del último dato del Ministerio.' : '';

/** Enero a mayo, la época de lluvias de la costa. */
export const esTemporadaDeLluvias = (fecha: Date): boolean => fecha.getMonth() <= 4;

export const textoEsperado = (s: Semaforo): string | null =>
  s.esperado === null || !s.rango ? null : `Se estiman cerca de ${entero(s.esperado)} casos por semana, en promedio${s.fechasPrevistas && `, del ${s.fechasPrevistas}`}.`;

/** Contra qué se compara lo que se estima; vacío si el servicio no lo manda. */
export const textoComparacion = (s: Semaforo): string =>
  s.reciente === null || s.esperado === null
    ? ''
    : `Para comparar: en las últimas semanas ya confirmadas hubo, en promedio, ${entero(s.reciente)} casos por semana.`;

export const textoRango = (s: Semaforo): string | null =>
  s.rango
    ? s.rango.inferior === s.rango.superior
      ? `Cerca de ${entero(s.rango.superior)} casos por semana en la provincia.`
      : `Entre ${entero(s.rango.inferior)} y ${entero(s.rango.superior)} casos por semana en la provincia.`
    : null;

/** Con qué se compara este color; el nivel del panel de supervisión mide otra cosa. */
export const NOTA_COLOR =
  'El nivel compara los casos con los de la misma época en años anteriores. No es el nivel de riesgo que usa el equipo de supervisión: ese estima los casos que vienen y los compara con los de otras provincias, así que pueden no coincidir.';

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
