/**
 * Lo real que usa la siembra: pronóstico (ml-service) y lluvia semanal (datos-service). El script lo
 * guarda en datos-demo/entradas: con la misma fecha y el mismo archivo salen las mismas lecturas.
 */
import { JwtService } from '@nestjs/jwt';
import { leerSemana, restar, semanaDe } from '../semana';
import { NIVELES, Nivel, RespuestaPronostico, SemanaPronostico, semanasDemo, serieDe } from './pronostico';

export interface Entradas {
  fecha_fin: string;
  semanas: { id: string; nivel: Nivel; casos: number; base?: number; lluvia_mm: number | null }[];
  avisos: string[];
}

export interface ClimaSemanal {
  anio: number;
  semana: number;
  lluviaMm: number;
}

const DIA = 86_400_000;
const idDe = (c: ClimaSemanal) => `${c.anio}-${String(c.semana).padStart(2, '0')}`;
const promedio = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;

/**
 * «Ahora» de los datos: las 07:00 de Ecuador del último día, para que repetir el mismo día dé lo mismo.
 * Si hoy aún no son las 07:00, la hora real.
 */
export function corteDe(fechaFin: string | undefined, real: Date): { fecha: string; ahora: Date } {
  const hoy = new Date(real.getTime() - 5 * 3_600_000).toISOString().slice(0, 10);
  const fecha = fechaFin || hoy;
  const corte = new Date(`${fecha}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha) || Number.isNaN(corte.getTime()) || corte.toISOString().slice(0, 10) !== fecha) {
    throw new Error('La fecha final va como AAAA-MM-DD');
  }
  return { fecha, ahora: fecha === hoy && real < corte ? real : corte };
}

/** Lluvia de 2 y 3 semanas antes de cada una: el tiempo del agua a los huevos. */
export function lluviaRetrasada(clima: ClimaSemanal[], ahora: Date) {
  const vistas = new Map(clima.map((c) => [idDe(c), c.lluviaMm]));
  const avisos: string[] = [];
  const de = (id: string): number | null => {
    const real = vistas.get(id);
    if (real !== undefined) return real;
    const historico = clima.filter((c) => c.semana === Number(id.slice(5))).map((c) => c.lluviaMm);
    if (!historico.length) return null;
    const aviso = `Sin lluvia de la semana ${id}: se usa el promedio de esa semana en otros años`;
    if (!avisos.includes(aviso)) avisos.push(aviso);
    return promedio(historico);
  };
  const valores = semanasDemo(ahora).map((s) => {
    const dos = [2, 3].map((n) => de(restar(s, n).id)).filter((v): v is number => v !== null);
    return dos.length ? Math.round(promedio(dos) * 10) / 10 : null;
  });
  return { valores, avisos };
}

export function armarEntradas(fecha: string, ahora: Date, pronostico: RespuestaPronostico, clima: ClimaSemanal[] | null): Entradas {
  const semanas = semanasDemo(ahora);
  const { serie, avisos } = serieDe(pronostico, semanas);
  const lluvia = clima && lluviaRetrasada(clima, ahora);
  return {
    fecha_fin: fecha,
    semanas: serie.map(({ semana, nivel, casos, base }, i) => ({
      id: semana.id, nivel, casos, ...(base !== undefined && { base }), lluvia_mm: lluvia?.valores[i] ?? null,
    })),
    avisos: [...avisos, ...(lluvia ? lluvia.avisos : ['Sin lluvia: no influye en estas lecturas'])],
  };
}

/** Comprueba un archivo guardado: tiene que ser de las mismas 12 semanas. */
export function leerEntradas(e: Entradas, ahora: Date): { serie: SemanaPronostico[]; lluvia: (number | null)[] } {
  const esperadas = semanasDemo(ahora).map((s) => s.id);
  if (!Array.isArray(e?.semanas) || e.semanas.map((s) => s.id).join() !== esperadas.join()
    || e.semanas.some((s) => !NIVELES.includes(s.nivel) || !Number.isFinite(s.casos))) {
    throw new Error('El archivo de entradas no corresponde a esa fecha: usa -ActualizarEntradas');
  }
  return {
    serie: e.semanas.map(({ id, nivel, casos, base }) => ({ semana: leerSemana(id)!, nivel, casos, ...(base !== undefined && { base }) })),
    lluvia: e.semanas.map((s) => s.lluvia_mm),
  };
}

export async function pedirClima(url: string, jwtSecret: string, ahora: Date): Promise<ClimaSemanal[]> {
  const token = new JwtService({ secret: jwtSecret }).sign({ sub: 'datos-demo', rol: 'SERVICIO' }, { expiresIn: '5m' });
  // Diez años bastan para el promedio de una semana sin dato
  const desde = semanaDe(new Date(ahora.getTime() - 10 * 365 * DIA)).id;
  const res = await fetch(`${url.replace(/\/+$/, '')}/api/datos/series?provincia=EL_ORO&desde=${desde}`, {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) throw new Error(`datos-service respondió ${res.status} al pedir la lluvia`);
  return ((await res.json()) as { clima: ClimaSemanal[] }).clima;
}
