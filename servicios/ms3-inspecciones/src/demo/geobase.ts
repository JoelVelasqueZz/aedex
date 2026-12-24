import { BARRIOS, generarDatos } from '../geolab/datos';
import { areaKm2 } from '../geolab/geometria';
import { Datos, SOURCE } from '../geolab/modelo';
import { IntervencionDemo, LecturaDemo, Manifiesto } from './generador';

/**
 * La geobase con las mismas zonas, ovitrampas y lecturas que la operación, para que el mapa y el
 * ranking cuenten lo mismo. Las viviendas siguen siendo las 300 de Machala: en los demás cantones
 * no se generan puntos que puedan pasar por casas.
 */
export function geobaseDemo({ lote, zonas, trampas }: Manifiesto, lecturas: LecturaDemo[], intervenciones: IntervencionDemo[] = []): Datos {
  const comun = (canton: string) => ({ source: SOURCE, canton, lote });
  const cantonDe = new Map(zonas.map((z) => [z.id, z.canton]));
  const nombreDeZona = new Map(trampas.map((t) => [t.objeto_id, t]));
  const punto = (lng: number, lat: number) => ({ type: 'Point' as const, coordinates: [lng, lat] as [number, number] });

  /** Los barrios de Machala conservan sus ids de siempre. */
  const idBarrio = (z: Manifiesto['zonas'][number]) => {
    const conocido = BARRIOS.findIndex((b) => b.nombre === z.nombre);
    return conocido >= 0 ? `barrio-${String(conocido + 1).padStart(2, '0')}` : `barrio-${z.id}`;
  };

  return {
    barrios: zonas.map((z) => {
      return {
        _id: idBarrio(z),
        nombre: z.nombre,
        geometria: z.geom,
        area_km2: Number(areaKm2(z.geom.coordinates[0]).toFixed(6)),
        ...comun(z.canton),
      };
    }),
    viviendas: generarDatos().viviendas.map((v) => ({ ...v, ...comun('Machala') })),
    ovitrampas: trampas.map((t) => ({
      _id: t.nombre,
      ubicacion: punto(t.lng, t.lat),
      lecturas: lecturas.filter((l) => l.trampa.objeto_id === t.objeto_id).length,
      ...comun(cantonDe.get(t.zona_id)!),
    })),
    focos: lecturas
      .filter((l) => l.huevos > 0)
      .sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime())
      .map((l, i) => {
        const trampa = nombreDeZona.get(l.trampa.objeto_id)!;
        return {
          _id: `foco-${String(i + 1).padStart(3, '0')}`,
          ovitrampa_id: trampa.nombre,
          ubicacion: punto(trampa.lng, trampa.lat),
          fecha: l.timestamp,
          huevos: l.huevos,
          ...comun(cantonDe.get(trampa.zona_id)!),
        };
      }),
    intervenciones: intervenciones.map((i) => ({
      _id: i.id, barrio_id: idBarrio(zonas.find((z) => z.id === i.zona_id)!), zona_id: i.zona_id, tipo: i.tipo, fecha: i.fecha,
      ...comun(i.canton),
    })),
  };
}
