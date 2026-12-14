import { csv } from '../../core/csv';
import { Cercano } from './tipos';

export { descargar } from '../../core/csv';

/**
 * Viviendas dentro del radio de un foco. Los datos son SIMULADOS: con datos reales habría que
 * revisar esta exportación (la ubicación de una vivienda es un dato personal).
 */
export function csvViviendas(viviendas: Cercano[], barrios: Map<string, string>, foco: string, radio: number): string {
  return csv([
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
  ]);
}
