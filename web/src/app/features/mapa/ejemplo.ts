/** Respuestas mínimas para las pruebas, con la forma de /api/geolab. */
import { Densidad, Geobase } from './tipos';

const punto = (capa: string, id: string, coordinates: [number, number], extra: object = {}) => ({
  type: 'Feature' as const,
  id,
  geometry: { type: 'Point' as const, coordinates },
  properties: { capa, source: 'SIMULADO', barrio_id: 'barrio-01', ...extra },
});

const barrio = (id: string, nombre: string, lng: number) => ({
  type: 'Feature' as const,
  id,
  geometry: {
    type: 'Polygon' as const,
    coordinates: [[[lng, -3.27], [lng + 0.01, -3.27], [lng + 0.01, -3.25], [lng, -3.25], [lng, -3.27]]],
  },
  properties: { capa: 'barrios', source: 'SIMULADO', nombre, area_km2: 2 },
});

export const EJEMPLO = {
  type: 'FeatureCollection',
  simulado: true,
  aviso: 'Datos simulados con fines académicos.',
  features: [
    barrio('barrio-01', '<b>Centro</b> (simulado)', -79.96),
    barrio('barrio-02', 'Norte (simulado)', -79.945),
    punto('viviendas', 'viv-001', [-79.955, -3.26]),
    punto('viviendas', 'viv-002', [-79.9551, -3.2601]),
    punto('ovitrampas', 'ovi-01', [-79.956, -3.261], { focos: 1, huevos: 78 }),
    punto('ovitrampas', 'ovi-02', [-79.953, -3.259], { focos: 0, huevos: 0 }),
    punto('focos', 'foco-01', [-79.956, -3.261], { ovitrampa_id: 'ovi-01', fecha: '2026-11-23T13:00:00.000Z', huevos: 78 }),
    punto('focos', 'foco-02', [-79.952, -3.258], { ovitrampa_id: 'ovi-03', fecha: '2026-11-24T13:00:00.000Z', huevos: 8 }),
  ],
} as unknown as Geobase;

const fila = (barrio_id: string, nombre: string, focos: number, huevos: number) => ({
  barrio_id, nombre, area_km2: 2, focos, huevos, viviendas: 60, ovitrampas: 5,
  ovitrampas_con_focos: focos, focos_por_km2: focos / 2, huevos_por_km2: huevos / 2, focos_por_100_viviendas: 0,
});

export const DENSIDAD: Densidad[] = [fila('barrio-01', 'Centro (simulado)', 2, 86), fila('barrio-02', 'Norte (simulado)', 0, 0)];

export const VIVIENDAS_DE_FOCO = {
  foco: { id: 'foco-01', huevos: 78 },
  radio_m: 200,
  total: 2,
  viviendas: [
    { id: 'viv-001', barrio_id: 'barrio-01', distancia_m: 15.2, ubicacion: { type: 'Point', coordinates: [-79.955, -3.26] } },
    { id: 'viv-002', barrio_id: 'barrio-01', distancia_m: 40, ubicacion: { type: 'Point', coordinates: [-79.9551, -3.2601] } },
  ],
};
