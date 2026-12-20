/** El nivel de riesgo de El Oro que calcula ml-service: se lee, nunca se cambia. */
import { JwtService } from '@nestjs/jwt';
import { Semana, leerSemana, restar, semanaDe } from '../semana';

export const NIVELES = ['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'] as const;
export type Nivel = (typeof NIVELES)[number];

export interface SemanaPronostico {
  semana: Semana;
  nivel: Nivel;
  casos: number;
}

interface Punto {
  anio: number;
  semana: number;
  nivelRiesgo: string | null;
  casos: number;
}

export interface RespuestaPronostico {
  estimaciones?: Punto[];
  pronostico?: Punto[];
}

/** Las 5 semanas que se siembran, de la más antigua a la actual. */
export const semanasDemo = (ahora: Date): Semana[] => {
  const actual = semanaDe(ahora);
  return [4, 3, 2, 1, 0].map((n) => restar(actual, n));
};

/** Cada semana con su nivel; si el pronóstico no la tiene, usa la más cercana y lo avisa. */
export function serieDe(respuesta: RespuestaPronostico, semanas: Semana[]) {
  const puntos = [...(respuesta.estimaciones ?? []), ...(respuesta.pronostico ?? [])].flatMap((p) => {
    const semana = leerSemana(`${p.anio}-${String(p.semana).padStart(2, '0')}`);
    return semana && NIVELES.includes(p.nivelRiesgo as Nivel)
      ? [{ semana, nivel: p.nivelRiesgo as Nivel, casos: p.casos }]
      : [];
  });
  if (!puntos.length) throw new Error('ml-service no tiene pronóstico de El Oro con nivel de riesgo');
  const avisos: string[] = [];
  const serie: SemanaPronostico[] = semanas.map((semana) => {
    const distancia = (p: SemanaPronostico) => Math.abs(p.semana.desde.getTime() - semana.desde.getTime());
    const cercano = puntos.reduce((a, b) => (distancia(b) < distancia(a) ? b : a));
    if (cercano.semana.id !== semana.id) {
      avisos.push(`Sin pronóstico para la semana ${semana.id}: se usa la ${cercano.semana.id} (${cercano.nivel})`);
    }
    return { semana, nivel: cercano.nivel, casos: cercano.casos };
  });
  return { serie, avisos };
}

export async function pedirPronostico(url: string, jwtSecret: string): Promise<RespuestaPronostico> {
  const token = new JwtService({ secret: jwtSecret }).sign({ sub: 'datos-demo', rol: 'SERVICIO' }, { expiresIn: '5m' });
  const res = await fetch(`${url.replace(/\/+$/, '')}/api/ml/pronostico?provincia=EL_ORO&semanas=4`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`ml-service respondió ${res.status} al pedir el pronóstico`);
  return (await res.json()) as RespuestaPronostico;
}
