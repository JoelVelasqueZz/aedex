import { AVISO, Capa, SOURCE } from './modelo';

/** Toda respuesta del geolab declara que los datos son simulados. */
export const envolver = <T>(datos: T) => ({ simulado: true, source: SOURCE, aviso: AVISO, datos });

/** FeatureCollection (RFC 7946, [lng, lat]) que Leaflet carga con L.geoJSON(). */
export function coleccionGeoJson(capas: Partial<Record<Capa, object[]>>) {
  const features = Object.entries(capas).flatMap(([capa, documentos]) =>
    documentos!.map((documento) => {
      const { _id, geometria, ubicacion, source, ...resto } = documento as Record<string, unknown>;
      return { type: 'Feature', id: _id, geometry: geometria ?? ubicacion, properties: { capa, source, ...resto } };
    }),
  );
  return { type: 'FeatureCollection', simulado: true, aviso: AVISO, features };
}
