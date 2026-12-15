import { generarDatos } from './datos';
import { coleccionGeoJson, envolver } from './geojson';

describe('salida del geolab', () => {
  it('envolver marca la respuesta como simulada', () => {
    expect(envolver([1])).toEqual({ simulado: true, source: 'SIMULADO', aviso: expect.stringContaining('simulados'), datos: [1] });
  });

  it('coleccionGeoJson genera Features con [lng, lat], capa y source', () => {
    const { barrios, focos } = generarDatos();
    const fc = coleccionGeoJson({ barrios, focos: focos.map((f) => ({ ...f, barrio_id: 'barrio-01' })) });
    expect(fc).toMatchObject({ type: 'FeatureCollection', simulado: true });
    expect(fc.features).toHaveLength(17);
    expect(fc.features[0]).toEqual({
      type: 'Feature',
      id: 'barrio-01',
      geometry: barrios[0].geometria,
      properties: { capa: 'barrios', source: 'SIMULADO', nombre: barrios[0].nombre, area_km2: barrios[0].area_km2 },
    });
    expect(fc.features[5].properties).toMatchObject({ capa: 'focos', huevos: focos[0].huevos, barrio_id: 'barrio-01' });
    expect(fc.features[5].geometry).toEqual(focos[0].ubicacion);
  });
});
