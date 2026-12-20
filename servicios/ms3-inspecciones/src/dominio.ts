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

/** Aviso de un ciudadano. Sin nombre ni correo; la ubicación ya llega redondeada. */
export interface Reporte {
  _id: string;
  usuario_id: string;
  tipo_criadero: TipoCriadero;
  ubicacion: { type: 'Point'; coordinates: [number, number] };
  foto?: import('mongodb').ObjectId;
  simulado: boolean;
  creado_en: Date;
}
