import { csvTabla } from '../../core/csv';
import { fechaHora } from '../../core/fechas';
import { Inspeccion } from '../../core/inspecciones-api';

export const TIPOS: Record<string, string> = { OVITRAMPA: 'Ovitrampa', PUNTO_CRITICO: 'Punto crítico', VIVIENDA: 'Vivienda' };
export const AGUA: Record<string, string> = { CON_AGUA: 'Con agua', SECA: 'Seca' };
export const CANALES: Record<string, string> = { NFC: 'NFC', QR: 'QR', MANUAL: 'Manual' };

export const validacion = ({ validacion: v }: Inspeccion) => (v.manual ? 'Sin firma' : v.firma_ok ? 'Firma válida' : 'Firma no válida');

const COLUMNAS = [
  'inspeccion', 'fecha', 'tipo', 'zona', 'canal', 'agua', 'huevos', 'validacion', 'distancia_m', 'latitud', 'longitud',
  'sin_conexion', 'observaciones',
];

/** Sin el técnico. Los datos de inspección de este proyecto son simulados y así se declaran. */
export function csvInspecciones(lista: Inspeccion[], zona: (id: string) => string): string {
  return csvTabla(
    COLUMNAS,
    lista.map((i) => [
      i.id,
      fechaHora(i.timestamp),
      TIPOS[i.tipo] ?? i.tipo,
      zona(i.zona_id),
      CANALES[i.canal] ?? i.canal,
      AGUA[i.formulario.estado] ?? i.formulario.estado,
      i.formulario.huevos,
      validacion(i),
      i.validacion.distancia_m,
      i.gps.coordinates[1],
      i.gps.coordinates[0],
      i.capturada_offline ? 'sí' : 'no',
      i.formulario.observaciones ?? '',
    ]),
    true,
  );
}
