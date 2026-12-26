/**
 * Quién trabaja, dónde y a qué hora: rutas de los técnicos, jornada laboral, instalaciones y altas de
 * las cuentas. No depende del pronóstico: lo usan igual tag-service (instalaciones), el script de
 * cuentas (altas) y el generador.
 */
import type { Azar, Manifiesto, TrampaDemo } from './generador';
import { Semana } from '../semana';

const DIA = 86_400_000;
const HORA = 3_600_000;
const MINUTO = 60_000;
/** Ecuador: UTC-5 sin horario de verano. */
const DESFASE = 5 * HORA;

/** Zonas de cada técnico, en el orden en que las recorre durante la semana. */
export const RUTAS: Record<string, string[]> = {
  'sim-tecnico-1': ['sim-machala-centro', 'sim-machala-9-de-mayo', 'sim-machala-el-bosque', 'sim-machala-la-providencia'],
  'sim-tecnico-2': ['sim-machala-las-brisas', 'sim-machala-puerto-bolivar', 'sim-machala-jubones', 'sim-machala-el-cambio', 'sim-machala-el-retiro'],
  'sim-tecnico-3': ['sim-huaquillas-este', 'sim-huaquillas-oeste', 'sim-huaquillas-hualtaco', 'sim-huaquillas-milton-reyes', 'sim-huaquillas-union-lojana'],
  'sim-tecnico-4': ['sim-arenillas', 'sim-arenillas-palmales', 'sim-las-lajas-la-victoria', 'sim-las-lajas-la-libertad'],
  'sim-tecnico-5': ['sim-santa-rosa-norte', 'sim-santa-rosa-sur', 'sim-santa-rosa-bellamaria', 'sim-atahualpa-paccha', 'sim-atahualpa-ayapamba'],
  'sim-tecnico-6': ['sim-pasaje-norte', 'sim-pasaje-sur', 'sim-el-guabo', 'sim-el-guabo-barbones', 'sim-chilla'],
  'sim-tecnico-7': ['sim-pinas', 'sim-pinas-moromoro', 'sim-portovelo', 'sim-portovelo-curtincapa', 'sim-zaruma', 'sim-zaruma-huertas'],
  'sim-tecnico-8': ['sim-balsas', 'sim-balsas-bellamaria', 'sim-marcabeli'],
};
export const TECNICOS = Object.keys(RUTAS);
export const SUPERVISORES = ['sim-supervision-1', 'sim-supervision-2'];
export const CIUDADANOS = Array.from({ length: 40 }, (_, i) => `sim-ciudadano-${String(i + 1).padStart(2, '0')}`);
/** Todas las personas inventadas: scripts/personas-demo.json da nombre y correo a cada clave. */
export const PERSONAS = [...SUPERVISORES, ...TECNICOS, ...CIUDADANOS];

/** Feriados nacionales de fecha fija (mes-día). El carnaval y el Viernes Santo cambian cada año y no están. */
const FERIADOS = ['01-01', '05-01', '05-24', '08-10', '10-09', '11-02', '11-03', '12-25'];

export const esLaborable = (fecha: Date): boolean => {
  const local = new Date(fecha.getTime() - DESFASE);
  const dia = local.getUTCDay();
  return dia >= 1 && dia <= 5 && !FERIADOS.includes(local.toISOString().slice(5, 10));
};
/** Minutos desde las 00:00 de Ecuador. */
export const minutoDelDia = (fecha: Date): number => {
  const local = new Date(fecha.getTime() - DESFASE);
  return local.getUTCHours() * 60 + local.getUTCMinutes();
};
export const INICIO_JORNADA = 8 * 60;
export const FIN_JORNADA = 16 * 60 + 30;
export const enJornada = (fecha: Date): boolean =>
  esLaborable(fecha) && minutoDelDia(fecha) >= INICIO_JORNADA && minutoDelDia(fecha) <= FIN_JORNADA;

/** La misma hora si es laborable; si no, la mañana del siguiente día hábil. `r` en [0, 1). */
export function enHorarioDeOficina(ms: number, r: number): Date {
  if (enJornada(new Date(ms))) return new Date(ms);
  let dia = Math.floor((ms - DESFASE) / DIA) * DIA + DESFASE;
  if (!esLaborable(new Date(dia)) || ms - dia >= INICIO_JORNADA * MINUTO) dia += DIA;
  while (!esLaborable(new Date(dia))) dia += DIA;
  return new Date(dia + (INICIO_JORNADA + 15) * MINUTO + Math.floor(r * 180 * MINUTO));
}

/** Zonas de cada técnico en ese manifiesto; una zona sin ruta conocida se reparte por turno. */
export function rutasDe(manifiesto: Manifiesto): Map<string, string[]> {
  const ids = manifiesto.zonas.map((z) => z.id);
  const rutas = new Map(TECNICOS.map((t) => [t, RUTAS[t].filter((z) => ids.includes(z))]));
  const conocidas = new Set(Object.values(RUTAS).flat());
  ids.filter((id) => !conocidas.has(id)).forEach((id, i) => rutas.get(TECNICOS[i % TECNICOS.length])!.push(id));
  return rutas;
}

/** Trabajo por la mañana hasta las 12:30 y desde las 13:30; el último registro, a las 16:20 como tarde. */
const MANANA = 270;
const TRABAJO = 440;

/**
 * La hora a la que cada técnico pasa por cada ovitrampa esa semana: una tras otra, con traslados entre
 * zonas y pausa a mediodía. Es la de toda su ruta, se visiten todas o no.
 */
export function horarioDe(manifiesto: Manifiesto, semana: Semana, azar: Azar): Map<string, Date> {
  const horas = new Map<string, Date>();
  const dias = [1, 2, 3, 4, 5].filter((d) => esLaborable(new Date(semana.desde.getTime() + d * DIA)));
  for (const [tecnico, zonas] of rutasDe(manifiesto)) {
    const jornadas = new Map<number, { id: string; minuto: number }[]>();
    const reloj = new Map<number, number>();
    zonas.forEach((zona, j) => {
      const dia = dias[Math.floor((j * dias.length) / zonas.length)];
      let t = reloj.has(dia) ? reloj.get(dia)! + 25 + azar('traslado', zona, semana.id) * 25 : 5 + azar('salida', tecnico, semana.id, dia) * 25;
      const paradas = jornadas.get(dia) ?? [];
      jornadas.set(dia, paradas);
      const trampas = manifiesto.trampas.filter((x) => x.zona_id === zona).sort((a, b) => (a.nombre < b.nombre ? -1 : 1));
      for (const { objeto_id } of trampas) {
        paradas.push({ id: objeto_id, minuto: t });
        t += 12 + azar('parada', objeto_id, semana.id) * 10;
      }
      reloj.set(dia, t);
    });
    for (const [dia, paradas] of jornadas) {
      const ultima = Math.max(...paradas.map((p) => p.minuto));
      const escala = ultima > TRABAJO ? TRABAJO / ultima : 1;
      for (const { id, minuto } of paradas) {
        const m = minuto * escala;
        const reloj = INICIO_JORNADA + m + (m > MANANA ? 60 : 0);
        horas.set(id, new Date(semana.desde.getTime() + dia * DIA + Math.floor(reloj * 60) * 1000));
      }
    }
  }
  return horas;
}

export interface InstalacionDemo {
  objeto_id: string;
  /** Clave de la persona, no su id de cuenta. */
  tecnico: string;
  en: Date;
  precision: number;
}

/** Las ovitrampas se colocan en las dos primeras semanas: una zona sí y otra no de cada ruta. */
export function semanaDeInstalacion(manifiesto: Manifiesto): Map<string, number> {
  return new Map([...rutasDe(manifiesto).values()].flatMap((zonas) => zonas.map((z, j): [string, number] => [z, j % 2])));
}

export function instalacionesDe(manifiesto: Manifiesto, semanas: Semana[], azar: Azar): InstalacionDemo[] {
  const cuando = semanaDeInstalacion(manifiesto);
  const horarios = [0, 1].map((w) => horarioDe(manifiesto, semanas[w], azar));
  const tecnicoDe = new Map([...rutasDe(manifiesto)].flatMap(([t, zonas]) => zonas.map((z): [string, string] => [z, t])));
  return manifiesto.trampas.map((t: TrampaDemo) => ({
    objeto_id: t.objeto_id,
    tecnico: tecnicoDe.get(t.zona_id)!,
    en: horarios[cuando.get(t.zona_id)!].get(t.objeto_id)!,
    precision: 4 + Math.floor(azar('precision-instalacion', t.objeto_id) * 9),
  }));
}

/** Cuándo se creó cada cuenta: el personal antes de empezar; la ciudadanía, poco a poco. */
export function altasDe(semanas: Semana[], azar: Azar): Record<string, Date> {
  const inicio = semanas[0].desde.getTime();
  const total = (semanas.length - 2) * 7;
  const a = (clave: string, dia: number, desde: number, horas: number): [string, Date] =>
    [clave, new Date(inicio + dia * DIA + Math.floor((desde + azar('alta', clave) * horas) * HORA))];
  return Object.fromEntries([
    // La primera semana empieza en domingo: -12 es martes y -6, lunes
    ...SUPERVISORES.map((c, i) => a(c, -12 + i, 9, 6)),
    ...TECNICOS.map((c, i) => a(c, -6 + (i % 4), 8.5, 7)),
    ...CIUDADANOS.map((c, i) => a(c, i < 8 ? i - 8 : Math.floor(((i - 8) / 32) * total), 7.5, 13)),
  ]);
}
