import { Canton } from '../core/canton';
import { Posicion } from '../core/geo';

export type TipoCriadero = 'LLANTA' | 'TANQUE' | 'RECIPIENTE' | 'MACETA_O_FLORERO' | 'BOTELLA_O_LATA' | 'CANALETA' | 'OTRO';

/** La misma lista cerrada que valida inspection-service. */
export const TIPOS_CRIADERO: { valor: TipoCriadero; texto: string }[] = [
  { valor: 'LLANTA', texto: 'Llanta' },
  { valor: 'TANQUE', texto: 'Tanque' },
  { valor: 'RECIPIENTE', texto: 'Recipiente' },
  { valor: 'MACETA_O_FLORERO', texto: 'Maceta o florero' },
  { valor: 'BOTELLA_O_LATA', texto: 'Botella o lata' },
  { valor: 'CANALETA', texto: 'Canaleta' },
  { valor: 'OTRO', texto: 'Otro' },
];

export const nombreTipo = (tipo: TipoCriadero) => TIPOS_CRIADERO.find((t) => t.valor === tipo)?.texto ?? 'Criadero';

/** Hay un solo borrador de reporte por persona; este es su «objeto» en la cola. */
export const OBJETO_REPORTE = 'reporte';

/** Lo que espera inspection-service en el campo `datos` de un reporte. */
export interface DatosReporte {
  id: string;
  tipo_criadero: TipoCriadero;
  ubicacion: Posicion;
  /** Opcional: se elige en una lista, sin GPS. */
  canton?: Canton;
  /** false: «No publicar mi foto». Solo frena un uso público futuro; quien revisa la sigue viendo. */
  publicar_foto?: boolean;
  /** true: la ubicación no vino del GPS (última conocida o centro del cantón). Ausente = false. */
  ubicacion_aproximada?: boolean;
}

/** Los que pone supervisión. */
export type EstadoRevision = 'RECIBIDO' | 'EN_REVISION' | 'ATENDIDO' | 'DESCARTADO' | 'POR_CORREGIR';
/** ANULADO solo lo pone quien lo envió: el registro queda, pero no cuenta. */
export type EstadoReporte = EstadoRevision | 'ANULADO';
export type MotivoReporte =
  | 'TIPO_NO_COINCIDE' | 'UBICACION_DUDOSA' | 'FOTO_NO_CLARA' | 'NO_ES_CRIADERO'
  | 'DUPLICADO' | 'FUERA_DE_EL_ORO' | 'VISITADO' | 'RESUELTO_POR_EL_HOGAR';

/** Un reporte ya guardado en el servidor. */
export interface Reporte {
  id: string;
  tipo_criadero: TipoCriadero;
  ubicacion: Posicion;
  tiene_foto: boolean;
  simulado: boolean;
  creado_en: string;
  /** Los reportes anteriores a la revisión no lo traen: equivale a RECIBIDO. */
  estado?: EstadoReporte;
  motivo?: MotivoReporte;
  actualizado_en?: string;
  canton?: Canton;
  publicar_foto?: boolean;
  ubicacion_aproximada?: boolean;
  /** Huella del contenido: se manda al editar para no pisar un cambio hecho entretanto. */
  version?: string;
}

/** Mientras no esté atendido, descartado o anulado. El servidor lo exige igual. */
export const sePuedeCambiar = ({ estado }: Pick<Reporte, 'estado'>): boolean =>
  estado !== 'ATENDIDO' && estado !== 'DESCARTADO' && estado !== 'ANULADO';

const redondear = (grados: number) => Math.round(grados * 1000) / 1000;

/** ~100 m. El punto exacto no se guarda ni sale del teléfono. */
export const aproximar = ({ lat, lng }: Posicion & { precision?: number }): Posicion => ({ lat: redondear(lat), lng: redondear(lng) });

export interface OpcionesReporte {
  canton?: Canton | null;
  /** false cuando se marcó «No publicar mi foto». */
  publicarFoto?: boolean;
  /** true cuando la ubicación no vino del GPS. */
  ubicacionAproximada?: boolean;
}

export const datosReporte = (id: string, tipo: TipoCriadero, ubicacion: Posicion, opciones: OpcionesReporte = {}): DatosReporte => ({
  id,
  tipo_criadero: tipo,
  ubicacion: aproximar(ubicacion),
  ...(opciones.canton && { canton: opciones.canton }),
  // Solo se manda cuando se decide no publicar: sin el campo, el servidor no sabe nada de esta preferencia
  ...(opciones.publicarFoto === false && { publicar_foto: false }),
  // Solo cuando es true: sin el campo, el servidor entiende «medida con GPS»
  ...(opciones.ubicacionAproximada && { ubicacion_aproximada: true }),
});

export interface PasoEstado {
  texto: string;
  hecho: boolean;
  actual: boolean;
}

/**
 * La línea de estados que se ve en cada reporte: Recibido, En revisión y el cierre. Los estados
 * que se salen del camino (por corregir, descartado) cambian el último paso.
 */
export function pasosDeEstado(estado: EstadoReporte | undefined): PasoEstado[] {
  const e = estado ?? 'RECIBIDO';
  // Anulado corta el camino: no llegó (ni llegará) a revisarse hasta el final
  if (e === 'ANULADO') return [{ texto: 'Recibido', hecho: true, actual: false }, { texto: 'Anulado', hecho: true, actual: true }];
  const cierre = e === 'DESCARTADO' ? 'Descartado' : e === 'POR_CORREGIR' ? 'Por corregir' : 'Atendido';
  const nivel = { RECIBIDO: 0, EN_REVISION: 1, POR_CORREGIR: 2, ATENDIDO: 2, DESCARTADO: 2 }[e];
  return ['Recibido', 'En revisión', cierre].map((texto, i) => ({ texto, hecho: i <= nivel, actual: i === nivel }));
}

export const TEXTO_ESTADO: Record<EstadoReporte, string> = {
  RECIBIDO: 'Recibido',
  EN_REVISION: 'En revisión',
  ATENDIDO: 'Atendido',
  DESCARTADO: 'Descartado',
  POR_CORREGIR: 'Por corregir',
  ANULADO: 'Anulado',
};

/** Cómo se dice que un reporte ya no admite cambios. */
export const TEXTO_CERRADO: Partial<Record<EstadoReporte, string>> = {
  ATENDIDO: 'Ya fue atendido',
  DESCARTADO: 'Ya fue descartado',
  ANULADO: 'Ya está anulado',
};

/** Lo que dice cada motivo. Siempre en tono de ayuda, sin culpar a quien reportó. */
export const TEXTO_MOTIVO: Record<MotivoReporte, string> = {
  TIPO_NO_COINCIDE: 'El tipo de criadero no coincide con lo que se ve. Corrígelo y lo revisamos de nuevo.',
  UBICACION_DUDOSA: 'No pudimos ubicar bien el lugar. Vuelve a marcar tu ubicación y lo revisamos de nuevo.',
  FOTO_NO_CLARA: 'La foto no se veía con claridad.',
  NO_ES_CRIADERO: 'No se identificó un criadero en el reporte.',
  DUPLICADO: 'Ya había un reporte de este mismo lugar.',
  FUERA_DE_EL_ORO: 'El lugar queda fuera de la provincia de El Oro.',
  VISITADO: 'Personal de campo visitó el lugar. Gracias por avisar.',
  RESUELTO_POR_EL_HOGAR: 'El criadero ya fue resuelto en el hogar. Gracias por avisar.',
};
