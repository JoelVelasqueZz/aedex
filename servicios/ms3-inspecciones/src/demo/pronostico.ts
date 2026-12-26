/** El nivel de riesgo de El Oro que calcula ml-service: se lee, nunca se cambia. */
import { JwtService } from '@nestjs/jwt';
import { Semana, leerSemana, restar, semanaDe } from '../semana';

export const NIVELES = ['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'] as const;
export type Nivel = (typeof NIVELES)[number];

/** Proporción de ovitrampas positivas de una zona media según el nivel de riesgo. */
export const BASE_IPO: Record<Nivel, number> = { BAJO: 0.07, MEDIO: 0.18, ALTO: 0.36, MUY_ALTO: 0.55 };
/** Semanas que se siembran, contando la actual: unos cuatro meses. */
export const SEMANAS_DEMO = 17;

export interface SemanaPronostico {
  semana: Semana;
  nivel: Nivel;
  casos: number;
  /** Base del IPO interpolada según los casos; sin cortes no se puede calcular. */
  base?: number;
}

interface Punto {
  anio: number;
  semana: number;
  nivelRiesgo: string | null;
  casos: number;
  tasaPor100000?: number;
}

export interface RespuestaPronostico {
  estimaciones?: Punto[];
  pronostico?: Punto[];
  observado?: { anio: number; semana: number; casos: number }[];
  /** Tasas semanales por 100 000 donde empiezan MEDIO, ALTO y MUY_ALTO. */
  cortesRiesgo?: number[];
}

/** Las semanas que se siembran, de la más antigua a la actual. */
export const semanasDemo = (ahora: Date): Semana[] => {
  const actual = semanaDe(ahora);
  return Array.from({ length: SEMANAS_DEMO }, (_, i) => restar(actual, SEMANAS_DEMO - 1 - i));
};

/**
 * La base del IPO sin escalones: cada nivel vale su base en el centro de su banda de tasa y entre
 * centros se interpola. La tasa se acota a la banda del nivel, porque ml-service puede frenar el
 * nivel con el canal endémico.
 */
export function baseContinua(nivel: Nivel, tasa: number, [c1, c2, c3]: number[]): number {
  const bordes = [0, c1, c2, c3, Infinity];
  const banda = NIVELES.indexOf(nivel);
  const t = Math.min(bordes[banda + 1], Math.max(bordes[banda], tasa));
  const centros = [c1 / 2, (c1 + c2) / 2, (c2 + c3) / 2, c3 + (c3 - c2) / 2];
  const i = centros.findIndex((c) => t <= c);
  if (i === 0) return BASE_IPO.BAJO;
  if (i < 0) return BASE_IPO.MUY_ALTO;
  const [desde, hasta] = [BASE_IPO[NIVELES[i - 1]], BASE_IPO[NIVELES[i]]];
  return desde + ((hasta - desde) * (t - centros[i - 1])) / (centros[i] - centros[i - 1]);
}

const idSemana = (p: { anio: number; semana: number }) => leerSemana(`${p.anio}-${String(p.semana).padStart(2, '0')}`);

/**
 * Cada semana con su nivel. Si el pronóstico no la tiene, usa los casos observados y, si tampoco
 * están, la semana más cercana; en los dos casos lo avisa.
 */
export function serieDe(respuesta: RespuestaPronostico, semanas: Semana[]) {
  const puntos = [...(respuesta.estimaciones ?? []), ...(respuesta.pronostico ?? [])].flatMap((p) => {
    const semana = idSemana(p);
    return semana && NIVELES.includes(p.nivelRiesgo as Nivel)
      ? [{ semana, nivel: p.nivelRiesgo as Nivel, casos: p.casos, tasa: p.tasaPor100000 }]
      : [];
  });
  if (!puntos.length) throw new Error('ml-service no tiene pronóstico de El Oro con nivel de riesgo');
  // La población no viene en la respuesta: se deduce de los puntos que traen casos y tasa
  const conTasa = puntos.filter((p) => p.tasa);
  const casosPorTasa = conTasa.reduce((s, p) => s + p.casos, 0) / conTasa.reduce((s, p) => s + p.tasa!, 0);
  const cortes = respuesta.cortesRiesgo?.length === 3 && casosPorTasa > 0 ? respuesta.cortesRiesgo : null;
  const observados = new Map((respuesta.observado ?? []).map((o) => [idSemana(o)?.id, o.casos]));

  const avisos: string[] = [];
  const serie: SemanaPronostico[] = semanas.map((semana) => {
    const distancia = (p: (typeof puntos)[number]) => Math.abs(p.semana.desde.getTime() - semana.desde.getTime());
    const cercano = puntos.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
    let { nivel, casos } = cercano;
    if (cercano.semana.id !== semana.id) {
      const vistos = observados.get(semana.id);
      if (cortes && vistos !== undefined) {
        casos = vistos;
        nivel = NIVELES[cortes.filter((c) => vistos / casosPorTasa >= c).length];
        avisos.push(`Sin pronóstico para la semana ${semana.id}: se usan los casos observados (${nivel})`);
      } else {
        avisos.push(`Sin pronóstico para la semana ${semana.id}: se usa la ${cercano.semana.id} (${nivel})`);
      }
    }
    return { semana, nivel, casos, ...(cortes && { base: baseContinua(nivel, casos / casosPorTasa, cortes) }) };
  });
  return { serie, avisos };
}

/** 16 semanas es el tope de ml-service: con menos, una fecha de mediados de enero se queda sin su pronóstico. */
export async function pedirPronostico(url: string, jwtSecret: string): Promise<RespuestaPronostico> {
  const token = new JwtService({ secret: jwtSecret }).sign({ sub: 'datos-demo', rol: 'SERVICIO' }, { expiresIn: '5m' });
  const res = await fetch(`${url.replace(/\/+$/, '')}/api/ml/pronostico?provincia=EL_ORO&semanas=16`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ml-service respondió ${res.status} al pedir el pronóstico`);
  return (await res.json()) as RespuestaPronostico;
}
