export const TIPOS = ['OVITRAMPA', 'PUNTO_CRITICO', 'VIVIENDA'];
export const ESTADOS = ['ACTIVO', 'INACTIVO', 'RETIRADO'];
export const CANALES = ['NFC', 'QR', 'MANUAL'];
export const ESTADOS_AGUA = ['CON_AGUA', 'SECA'];

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface Punto {
  type: 'Point';
  coordinates: [number, number]; // [lng, lat]
}

export interface Trampa {
  _id: string; // objeto_id de tag-service
  nombre?: string; // ausente en eventos anteriores a que tag-service lo publicara
  tipo: string;
  estado: string;
  zona_id: string;
  ubicacion: Punto;
  /** Código oficial de la parroquia donde cae. Falta si está fuera de El Oro. */
  parroquia_id?: string;
  /** Parroquia urbana, si se cargaron: detalla `parroquia_id`, no la sustituye. */
  urbana_id?: string;
  /** Primer escaneo en el sitio. Falta en las que se registraron con coordenadas. */
  instalada_en?: Date;
  actualizado_en: Date;
}

export interface Inspeccion {
  _id: string; // generado por el cliente: es la clave de idempotencia
  objeto_id: string;
  tipo: string;
  zona_id: string;
  tecnico_id: number;
  canal: string;
  timestamp: Date;
  gps: Punto;
  validacion: {
    firma_ok: boolean;
    manual: boolean;
    en_geocerca: boolean;
    distancia_m: number;
    precision_gps_m?: number;
  };
  formulario: { estado: string; huevos: number; observaciones?: string };
  fotos: import('mongodb').ObjectId[];
  /** true cuando inspection.created ya está en el stream. */
  sincronizado: boolean;
  capturada_offline: boolean;
  recibido_en: Date;
  /** Solo en los datos de demostración. */
  simulado?: boolean;
  lote?: string;
}

/** Código oficial de seis cifras, o `u` y el código de la parroquia urbana. */
export const CODIGO_PARROQUIA = /^(07\d{4}|u\d{1,6})$/;

/** Las parroquias que recorre un técnico. Ordena lo que ve primero: no limita dónde puede trabajar. */
export interface Asignacion {
  _id: number; // usuario de auth-service
  parroquias: string[];
  /** null en la carga inicial. */
  asignado_por: number | null;
  actualizado_en: Date;
}

export interface Auditoria {
  creado_en: Date;
  accion: string;
  usuario_id?: number;
  inspeccion_id?: string;
  detalle?: Record<string, unknown>;
}

export const TIPOS_CRIADERO = [
  'LLANTA', 'TANQUE', 'RECIPIENTE', 'MACETA_O_FLORERO', 'BOTELLA_O_LATA', 'CANALETA', 'OTRO',
] as const;
export type TipoCriadero = (typeof TIPOS_CRIADERO)[number];

/** Los 14 cantones de El Oro, tal como se guardan. */
export const CANTONES = [
  'Arenillas', 'Atahualpa', 'Balsas', 'Chilla', 'El Guabo', 'Huaquillas', 'Las Lajas',
  'Machala', 'Marcabelí', 'Pasaje', 'Piñas', 'Portovelo', 'Santa Rosa', 'Zaruma',
] as const;
export type Canton = (typeof CANTONES)[number];

/** Revisión de un reporte por supervisión. Sin `revision`, el reporte está RECIBIDO. */
export const ESTADOS_REVISION = ['RECIBIDO', 'EN_REVISION', 'ATENDIDO', 'DESCARTADO', 'POR_CORREGIR'] as const;
export type EstadoRevision = (typeof ESTADOS_REVISION)[number];

/** Estados de un reporte: los de la revisión y ANULADO, que solo pone quien lo envió. */
export const ESTADOS_REPORTE = [...ESTADOS_REVISION, 'ANULADO'] as const;
export type EstadoReporte = (typeof ESTADOS_REPORTE)[number];
/** Con estos estados quien reportó ya no lo cambia. */
export const ESTADOS_CERRADOS: readonly EstadoReporte[] = ['ATENDIDO', 'DESCARTADO', 'ANULADO'];

/** Motivos predefinidos: no hay texto libre, así que no puede colarse un dato personal. */
export const MOTIVOS_POR_ESTADO = {
  POR_CORREGIR: ['TIPO_NO_COINCIDE', 'UBICACION_DUDOSA'],
  DESCARTADO: ['FOTO_NO_CLARA', 'NO_ES_CRIADERO', 'DUPLICADO', 'FUERA_DE_EL_ORO'],
  ATENDIDO: ['VISITADO', 'RESUELTO_POR_EL_HOGAR'],
} as const satisfies Partial<Record<EstadoRevision, readonly string[]>>;
export const MOTIVOS = Object.values(MOTIVOS_POR_ESTADO).flat() as string[];

/** A qué estados se puede pasar desde cada uno. ATENDIDO y DESCARTADO son finales. */
export const TRANSICIONES: Record<EstadoRevision, readonly EstadoRevision[]> = {
  RECIBIDO: ['EN_REVISION', 'ATENDIDO', 'DESCARTADO', 'POR_CORREGIR'],
  EN_REVISION: ['RECIBIDO', 'ATENDIDO', 'DESCARTADO', 'POR_CORREGIR'],
  // Quien reportó la corrige con PUT y vuelve a RECIBIDO
  POR_CORREGIR: ['ATENDIDO', 'DESCARTADO'],
  ATENDIDO: [],
  DESCARTADO: [],
};

export const MAXIMO_HISTORIAL = 20;

export interface CambioRevision {
  estado: EstadoReporte;
  motivo?: string;
  /** Quien revisó (SUPERVISOR o ADMIN), o null cuando lo hizo la persona al corregir o anular su reporte. */
  revisor_id: string | null;
  en: Date;
}

export interface Revision {
  estado: EstadoReporte;
  motivo?: string;
  revisor_id: string | null;
  actualizado_en: Date;
  /** Los últimos 20 cambios. */
  historial: CambioRevision[];
}

/** Aviso de un ciudadano. Sin nombre ni correo; la ubicación ya llega redondeada. */
export interface Reporte {
  _id: string;
  usuario_id: string;
  tipo_criadero: TipoCriadero;
  ubicacion: { type: 'Point'; coordinates: [number, number] };
  foto?: import('mongodb').ObjectId;
  /** Opcional: lo elige la persona en una lista, sin GPS. */
  canton?: Canton;
  /** Opcional: «No publicar mi foto» pone false. La foto la ve siempre el equipo de revisión; esto solo frena cualquier uso público futuro. */
  publicar_foto?: boolean;
  /** Opcional, ausente = false: la ubicación no vino del GPS (última conocida o centro del cantón). Solo se guarda cuando es true. */
  ubicacion_aproximada?: boolean;
  /** Ausente hasta la primera revisión (los reportes anteriores no se migran). */
  revision?: Revision;
  simulado: boolean;
  creado_en: Date;
}
