import { Injectable, NotFoundException } from '@nestjs/common';
import { Document } from 'mongodb';
import { BaseDatos } from '../mongo/base-datos';
import { coleccionGeoJson } from './geojson';
import { Barrio, Capa, Foco, Posicion, RADIO_TIERRA_M, Vivienda } from './modelo';

type Cercano = Vivienda & { distancia_m: number };

const punto = (coordinates: Posicion) => ({ type: 'Point' as const, coordinates });
const salida = ({ _id, barrio_id, ubicacion, distancia_m }: Vivienda & { distancia_m?: number }) => ({
  id: _id,
  barrio_id,
  ubicacion,
  ...(distancia_m !== undefined && { distancia_m: Math.round(distancia_m * 10) / 10 }),
});

/** Consultas geográficas de solo lectura sobre vectortrack_geolab (datos simulados). */
@Injectable()
export class GeolabService {
  constructor(private readonly bd: BaseDatos) {}

  private coleccion<T extends Document>(nombre: Capa) {
    return this.bd.geolab.collection<T & { _id: string }>(nombre);
  }

  /** $geoNear: los documentos más cercanos, con su distancia en metros. */
  private cercanos(capa: Capa, centro: Posicion, maxDistance?: number, limite?: number): Promise<Cercano[]> {
    return this.coleccion(capa)
      .aggregate<Cercano>([
        {
          $geoNear: {
            near: punto(centro),
            distanceField: 'distancia_m',
            spherical: true,
            ...(maxDistance && { maxDistance }),
          },
        },
        ...(limite ? [{ $limit: limite }] : []),
      ])
      .toArray();
  }

  async ovitrampasCercanas(lng: number, lat: number, limite = 5, radio?: number) {
    return (await this.cercanos('ovitrampas', [lng, lat], radio, limite)).map(salida);
  }

  async viviendasEnBarrio(barrioId: string) {
    const barrio = await this.coleccion<Barrio>('barrios').findOne({ _id: barrioId });
    if (!barrio) throw new NotFoundException('Barrio no encontrado');
    const lista = await this.coleccion<Vivienda>('viviendas')
      .find({ ubicacion: { $geoWithin: { $geometry: barrio.geometria } } })
      .toArray();
    return lista.map(salida);
  }

  async viviendasEnCirculo(lng: number, lat: number, radio: number) {
    const lista = await this.coleccion<Vivienda>('viviendas')
      .find({ ubicacion: { $geoWithin: { $centerSphere: [[lng, lat], radio / RADIO_TIERRA_M] } } })
      .toArray();
    return lista.map(salida);
  }

  async barrioEnPunto(lng: number, lat: number) {
    const b = await this.coleccion<Barrio>('barrios').findOne({
      geometria: { $geoIntersects: { $geometry: punto([lng, lat]) } },
    });
    return b && { id: b._id, nombre: b.nombre, area_km2: b.area_km2 };
  }

  /** Focos por barrio. Usa el barrio_id que la siembra materializó con $geoIntersects. */
  densidad() {
    const unir = (from: string) => ({ $lookup: { from, localField: '_id', foreignField: 'barrio_id', as: from } });
    return this.coleccion<Barrio>('barrios')
      .aggregate([
        unir('focos'),
        unir('viviendas'),
        {
          $project: {
            _id: 0,
            barrio_id: '$_id',
            nombre: 1,
            area_km2: 1,
            focos: { $size: '$focos' },
            viviendas: { $size: '$viviendas' },
            huevos: { $sum: '$focos.huevos' },
          },
        },
        {
          $addFields: {
            focos_por_km2: { $round: [{ $divide: ['$focos', '$area_km2'] }, 3] },
            focos_por_100_viviendas: {
              $cond: [
                { $eq: ['$viviendas', 0] },
                0,
                { $round: [{ $multiply: [100, { $divide: ['$focos', '$viviendas'] }] }, 2] },
              ],
            },
          },
        },
        { $sort: { focos_por_km2: -1, barrio_id: 1 } },
      ])
      .toArray();
  }

  private async visitas(foco: Foco, radio: number) {
    return (await this.cercanos('viviendas', foco.ubicacion.coordinates, radio)).map(salida);
  }

  async viviendasDeFoco(focoId: string, radio: number) {
    const foco = await this.coleccion<Foco>('focos').findOne({ _id: focoId });
    if (!foco) throw new NotFoundException('Foco no encontrado');
    const viviendas = await this.visitas(foco, radio);
    return {
      foco: { ...salida(foco), fecha: foco.fecha, huevos: foco.huevos },
      radio_m: radio,
      total: viviendas.length,
      viviendas,
    };
  }

  /** Radio de intervención de todos los focos: qué viviendas visitar, sin contarlas dos veces. */
  async intervencion(radio: number) {
    const focos = await this.coleccion<Foco>('focos').find().sort({ _id: 1 }).toArray();
    const veces = new Map<string, number>();
    const detalle = await Promise.all(
      focos.map(async (f) => {
        const ids = (await this.visitas(f, radio)).map((v) => v.id);
        ids.forEach((id) => veces.set(id, (veces.get(id) ?? 0) + 1));
        return { foco_id: f._id, barrio_id: f.barrio_id, total: ids.length, viviendas: ids };
      }),
    );
    return {
      radio_m: radio,
      viviendas_unicas: veces.size,
      en_mas_de_un_radio: [...veces.values()].filter((n) => n > 1).length,
      focos: detalle,
    };
  }

  async geojson(capas: readonly Capa[]) {
    const pares = await Promise.all(
      capas.map(async (c) => [c, await this.coleccion(c).find().sort({ _id: 1 }).toArray()] as const),
    );
    return coleccionGeoJson(Object.fromEntries(pares));
  }
}
