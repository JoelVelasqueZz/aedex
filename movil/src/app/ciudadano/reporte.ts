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
}

/** Un reporte ya guardado en el servidor. */
export interface Reporte {
  id: string;
  tipo_criadero: TipoCriadero;
  ubicacion: Posicion;
  tiene_foto: boolean;
  simulado: boolean;
  creado_en: string;
}

const redondear = (grados: number) => Math.round(grados * 1000) / 1000;

/** ~100 m. El punto exacto no se guarda ni sale del teléfono. */
export const aproximar = ({ lat, lng }: Posicion & { precision?: number }): Posicion => ({ lat: redondear(lat), lng: redondear(lng) });

export const datosReporte = (id: string, tipo: TipoCriadero, ubicacion: Posicion): DatosReporte => ({
  id,
  tipo_criadero: tipo,
  ubicacion: aproximar(ubicacion),
});
