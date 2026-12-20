/** Reglas de alerta. Solo hablan de huevos en trampas y criaderos: nunca de casos ni de personas. */

export const TIPOS = ['OVITRAMPA', 'PUNTO_CRITICO', 'VIVIENDA'];
export const REGLAS_POR_INSPECCION = ['OVITRAMPA_POSITIVA', 'CRIADERO_CON_HUEVOS'] as const;
export const REGLA_ZONA = 'ZONA_REINCIDENTE';
export const SEVERIDADES = ['BAJA', 'MEDIA', 'ALTA', 'CRITICA'] as const;
export const VENTANA_MS = 7 * 86_400_000;

export type Regla = (typeof REGLAS_POR_INSPECCION)[number] | typeof REGLA_ZONA;
export type Severidad = (typeof SEVERIDADES)[number];

/** Lo que trae inspection.created. */
export interface Inspeccion {
  inspeccion_id: string;
  objeto_id: string;
  zona_id: string;
  tipo: string;
  huevos: number;
  ocurrida_en: Date;
  /** Solo en los datos de demostración. */
  lote?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function leerEvento(c: Record<string, string>): Inspeccion | null {
  if (c.evento !== 'inspection.created') return null;
  const huevos = c.huevos?.trim() ? Number(c.huevos) : NaN;
  const ocurrida_en = new Date(c.timestamp);
  const valido =
    UUID.test(c.inspeccion_id) &&
    UUID.test(c.objeto_id) &&
    !!c.zona_id &&
    TIPOS.includes(c.tipo) &&
    Number.isInteger(huevos) &&
    huevos >= 0 &&
    !Number.isNaN(ocurrida_en.getTime());
  if (!valido) throw new Error('inspection.created con un campo inválido o ausente');
  const { inspeccion_id, objeto_id, zona_id, tipo } = c;
  return { inspeccion_id, objeto_id, zona_id, tipo, huevos, ocurrida_en, ...(c.lote && { lote: c.lote }) };
}

export function reglaDe(
  { tipo, huevos }: Pick<Inspeccion, 'tipo' | 'huevos'>,
  umbrales: { media: number; alta: number },
): { regla: Regla; severidad: Severidad } | null {
  if (huevos <= 0) return null;
  if (tipo !== 'OVITRAMPA') return { regla: 'CRIADERO_CON_HUEVOS', severidad: 'ALTA' };
  const severidad = huevos >= umbrales.alta ? 'ALTA' : huevos >= umbrales.media ? 'MEDIA' : 'BAJA';
  return { regla: 'OVITRAMPA_POSITIVA', severidad };
}

/** Semana ISO 8601 en UTC, por ejemplo 2026-W50. */
export function semanaIso(fecha: Date): string {
  const jueves = new Date(Date.UTC(fecha.getUTCFullYear(), fecha.getUTCMonth(), fecha.getUTCDate()));
  jueves.setUTCDate(jueves.getUTCDate() + 4 - (jueves.getUTCDay() || 7));
  const anio = jueves.getUTCFullYear();
  const semana = Math.ceil(((jueves.getTime() - Date.UTC(anio, 0, 1)) / 86_400_000 + 1) / 7);
  return `${anio}-W${String(semana).padStart(2, '0')}`;
}

/**
 * Busca la primera ventana móvil de 7 días (fin - 7 d, fin] que contenga la
 * inspección recibida (`t`) y tenga al menos `minimo` ovitrampas distintas.
 * El fin es la propia `t`, salvo que la inspección llegue tarde (sin señal) y
 * ya haya otras posteriores.
 */
export function finDeReincidencia(
  positivas: { objeto_id: string; ocurrida_en: Date }[],
  t: Date,
  minimo: number,
): { fin: Date; ovitrampas: number } | null {
  const hasta = (p: { ocurrida_en: Date }) => p.ocurrida_en.getTime();
  const fines = positivas
    .map(hasta)
    .filter((fin) => fin >= t.getTime() && fin - VENTANA_MS < t.getTime())
    .sort((a, b) => a - b);
  for (const fin of fines) {
    const dentro = positivas.filter((p) => hasta(p) <= fin && hasta(p) > fin - VENTANA_MS);
    const ovitrampas = new Set(dentro.map((p) => p.objeto_id)).size;
    if (ovitrampas >= minimo) return { fin: new Date(fin), ovitrampas };
  }
  return null;
}
