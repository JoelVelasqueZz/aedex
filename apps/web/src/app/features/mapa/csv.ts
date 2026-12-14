import { Cercano } from './tipos';

/** Comillas si hace falta, y apóstrofo ante lo que una hoja de cálculo tomaría como fórmula. */
function celda(valor: string | number): string {
  let t = String(valor);
  if (typeof valor === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/**
 * Viviendas dentro del radio de un foco. Los datos son SIMULADOS: con datos reales habría que
 * revisar esta exportación (la ubicación de una vivienda es un dato personal).
 */
export function csvViviendas(viviendas: Cercano[], barrios: Map<string, string>, foco: string, radio: number): string {
  const filas = [
    ['DATOS SIMULADOS'],
    [`VectorTrack El Oro. Viviendas a ${radio} m del foco ${foco}`],
    ['vivienda', 'barrio', 'latitud', 'longitud', 'distancia_m'],
    ...viviendas.map((v) => [
      v.id,
      barrios.get(v.barrio_id) ?? v.barrio_id,
      v.ubicacion.coordinates[1],
      v.ubicacion.coordinates[0],
      v.distancia_m,
    ]),
  ];
  // BOM para que Excel lo lea como UTF-8
  return '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}

export function descargar(nombre: string, contenido: string): void {
  const url = URL.createObjectURL(new Blob([contenido], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = nombre;
  a.click();
  URL.revokeObjectURL(url);
}
