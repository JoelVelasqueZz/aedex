import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';
import { EstadoReporte, EstadoRevision, MotivoReporte, TIPOS_CRIADERO, TEXTO_ESTADO, TipoCriadero } from '../ciudadano/reporte';

/** Un reporte tal como lo ve quien revisa: nunca trae a la persona que reportó. */
export interface ReporteRevision {
  id: string;
  tipo_criadero: TipoCriadero;
  canton?: Canton;
  ubicacion: Posicion;
  tiene_foto: boolean;
  publicar_foto?: boolean;
  /** true: la ubicación no vino del GPS. Ausente = false. */
  ubicacion_aproximada?: boolean;
  simulado: boolean;
  creado_en: string;
  estado: EstadoReporte;
  motivo?: MotivoReporte;
  actualizado_en?: string;
  /** Huella del contenido: se manda al cambiar el estado, para no cerrar algo que la persona cambió. */
  version?: string;
}

export interface PaginaRevision {
  items: ReporteRevision[];
  /** Cursor (`antes`) de la página que sigue, o null si no hay más. */
  siguiente: string | null;
}

export interface ResumenRevision {
  total: number;
  /** Los anuló quien los envió: no entran en ninguna de las otras cifras. */
  anulados: number;
  porEstado: Record<EstadoRevision, number>;
  porTipo: Partial<Record<TipoCriadero, number>>;
  porCanton: Record<string, number>;
  ultimos7Dias: number;
  sinRevisarMasDe48h: number;
  porDia: { dia: string; n: number }[];
}

/** Los que se cuentan en las métricas; ANULADO va aparte. */
export const ESTADOS: EstadoRevision[] = ['RECIBIDO', 'EN_REVISION', 'POR_CORREGIR', 'ATENDIDO', 'DESCARTADO'];

/** Los mismos cambios que acepta inspection-service; el servidor es quien manda y responde 409 si no. */
export const TRANSICIONES: Record<EstadoReporte, EstadoReporte[]> = {
  RECIBIDO: ['EN_REVISION', 'ATENDIDO', 'DESCARTADO', 'POR_CORREGIR'],
  EN_REVISION: ['RECIBIDO', 'ATENDIDO', 'DESCARTADO', 'POR_CORREGIR'],
  POR_CORREGIR: ['ATENDIDO', 'DESCARTADO'],
  ATENDIDO: [],
  DESCARTADO: [],
  ANULADO: [],
};

/** Motivos de la lista cerrada, por estado de destino. No hay texto libre. */
export const MOTIVOS_DE: Partial<Record<EstadoReporte, MotivoReporte[]>> = {
  POR_CORREGIR: ['TIPO_NO_COINCIDE', 'UBICACION_DUDOSA'],
  DESCARTADO: ['FOTO_NO_CLARA', 'NO_ES_CRIADERO', 'DUPLICADO', 'FUERA_DE_EL_ORO'],
  ATENDIDO: ['VISITADO', 'RESUELTO_POR_EL_HOGAR'],
};

/** Etiquetas para quien revisa (lo que lee la ciudadanía está en TEXTO_MOTIVO). */
export const ETIQUETA_MOTIVO: Record<MotivoReporte, string> = {
  TIPO_NO_COINCIDE: 'El tipo no coincide con la foto',
  UBICACION_DUDOSA: 'Ubicación dudosa',
  FOTO_NO_CLARA: 'Foto no clara',
  NO_ES_CRIADERO: 'No es un criadero',
  DUPLICADO: 'Duplicado',
  FUERA_DE_EL_ORO: 'Fuera de El Oro',
  VISITADO: 'Visitado por el equipo',
  RESUELTO_POR_EL_HOGAR: 'Resuelto por el hogar',
};

export interface Accion {
  estado: EstadoRevision;
  etiqueta: string;
  icono: string;
  /** Si tiene motivos, hay que elegir uno antes de enviar. */
  motivos: MotivoReporte[];
}

const ACCIONES: Record<EstadoRevision, Omit<Accion, 'motivos' | 'estado'>> = {
  RECIBIDO: { etiqueta: 'Devolver a recibidos', icono: 'arrow-undo-outline' },
  EN_REVISION: { etiqueta: 'Tomar para revisión', icono: 'eye-outline' },
  POR_CORREGIR: { etiqueta: 'Pedir corrección', icono: 'create-outline' },
  ATENDIDO: { etiqueta: 'Marcar atendido', icono: 'checkmark-circle-outline' },
  DESCARTADO: { etiqueta: 'Descartar', icono: 'close-circle-outline' },
};

/** Lo que se puede hacer con un reporte según su estado actual, en el orden en que se muestra. */
export function accionesDe(estado: EstadoReporte): Accion[] {
  const orden: EstadoRevision[] = ['EN_REVISION', 'ATENDIDO', 'POR_CORREGIR', 'DESCARTADO', 'RECIBIDO'];
  return orden
    .filter((e) => TRANSICIONES[estado].includes(e))
    .map((e) => ({ estado: e, ...ACCIONES[e], motivos: MOTIVOS_DE[e] ?? [] }));
}

export interface Filtros {
  estado?: EstadoReporte | '';
  canton?: Canton | '';
  /** Oficial o urbana (`u…`), siempre dentro del cantón elegido. */
  parroquia?: string;
  tipo?: TipoCriadero | '';
  antes?: string | null;
}

/** Los parámetros de la bandeja; lo que está vacío no se manda. */
export function consulta(f: Filtros, limite = 30): string {
  const p = new URLSearchParams();
  if (f.estado) p.set('estado', f.estado);
  if (f.canton) p.set('canton', f.canton);
  if (f.parroquia) p.set('parroquia', f.parroquia);
  if (f.tipo) p.set('tipo', f.tipo);
  if (f.antes) p.set('antes', f.antes);
  p.set('limite', String(limite));
  return p.toString();
}

const HORA = 3_600_000;

/** Cuánto lleva esperando, en palabras: «hace 3 h», «hace 2 días». */
export function textoEspera(creado: string, ahora: Date): string {
  const t = Date.parse(creado);
  if (Number.isNaN(t)) return '';
  const horas = Math.max(0, Math.floor((ahora.getTime() - t) / HORA));
  if (horas < 1) return 'hace menos de 1 h';
  if (horas < 24) return `hace ${horas} h`;
  const dias = Math.floor(horas / 24);
  return dias === 1 ? 'hace 1 día' : `hace ${dias} días`;
}

/** Un reporte nuevo que lleva más de 48 horas sin que nadie lo tome. */
export const atrasado = (r: Pick<ReporteRevision, 'estado' | 'creado_en'>, ahora: Date): boolean =>
  r.estado === 'RECIBIDO' && ahora.getTime() - Date.parse(r.creado_en) > 48 * HORA;

export const nombreTipoRevision = (t: TipoCriadero): string => TIPOS_CRIADERO.find((x) => x.valor === t)?.texto ?? 'Criadero';

/** Ubicación ya aproximada (unos 100 m), en texto: nunca un punto exacto sobre un mapa. */
export const textoUbicacion = (u: Posicion): string => `${u.lat.toFixed(3)}, ${u.lng.toFixed(3)}`;

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);

/** Lee el resumen con desconfianza: lo que falte cuenta como 0. */
export function interpretarResumen(crudo: unknown): ResumenRevision {
  const r = (crudo ?? {}) as Record<string, any>;
  const porEstado = Object.fromEntries(ESTADOS.map((e) => [e, num(r['por_estado']?.[e])])) as Record<EstadoRevision, number>;
  const porTipo: Partial<Record<TipoCriadero, number>> = {};
  for (const t of TIPOS_CRIADERO) porTipo[t.valor] = num(r['por_tipo']?.[t.valor]);
  const porCanton: Record<string, number> = {};
  for (const [k, v] of Object.entries((r['por_canton'] ?? {}) as Record<string, unknown>)) porCanton[k] = num(v);
  const porDia = (Array.isArray(r['por_dia']) ? r['por_dia'] : [])
    .map((d: any) => ({ dia: String(d?.dia ?? ''), n: num(d?.n) }))
    .filter((d: { dia: string }) => /^\d{4}-\d{2}-\d{2}$/.test(d.dia));
  return {
    total: num(r['total']),
    anulados: num(r['anulados']),
    porEstado,
    porTipo,
    porCanton,
    ultimos7Dias: num(r['ultimos_7_dias']),
    sinRevisarMasDe48h: num(r['sin_revisar_mas_de_48h']),
    porDia,
  };
}

/** Los cantones con más reportes (sin los de 0 ni «sin dato»), para no llenar la pantalla. */
export function topCantones(porCanton: Record<string, number>, cuantos = 5): { canton: string; n: number }[] {
  return Object.entries(porCanton)
    .filter(([c, n]) => c !== 'SIN_DATO' && n > 0)
    .map(([canton, n]) => ({ canton, n }))
    .sort((a, b) => b.n - a.n || a.canton.localeCompare(b.canton, 'es'))
    .slice(0, cuantos);
}

export const textoEstado = (e: EstadoReporte): string => TEXTO_ESTADO[e];

export interface FilaIndicador {
  semana: string;
  ovitrampas_leidas: number | null;
  ovitrampas_positivas: number | null;
  origen: string | null;
}

export interface PuntoIpo {
  semana: string;
  /** IPO provincial: positivas entre leídas, en %. */
  ipo: number | null;
  leidas: number;
}

/** Suma las zonas de cada semana: el IPO provincial es positivas entre leídas, no el promedio de los IPO. */
export function ipoProvincial(filas: readonly FilaIndicador[]): { puntos: PuntoIpo[]; simulado: boolean } {
  const por = new Map<string, { leidas: number; positivas: number }>();
  let simulado = false;
  for (const f of filas) {
    const a = por.get(f.semana) ?? { leidas: 0, positivas: 0 };
    a.leidas += num(f.ovitrampas_leidas);
    a.positivas += num(f.ovitrampas_positivas);
    por.set(f.semana, a);
    if (f.origen !== 'CAMPO') simulado = true;
  }
  const puntos = [...por.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([semana, a]) => ({ semana, leidas: a.leidas, ipo: a.leidas ? Math.round((a.positivas / a.leidas) * 1000) / 10 : null }));
  return { puntos, simulado };
}
