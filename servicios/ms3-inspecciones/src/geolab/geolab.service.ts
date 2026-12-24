import { Injectable, NotFoundException } from '@nestjs/common';
import { Document } from 'mongodb';
import { BaseDatos } from '../mongo/base-datos';
import { coleccionGeoJson } from './geojson';
import { Barrio, Capa, Foco, Intervencion, Ovitrampa, Posicion, RADIO_TIERRA_M, Vivienda } from './modelo';

type Cercano = Vivienda & { distancia_m: number };

export interface Periodo {
  desde?: Date;
  hasta?: Date;
}

export interface Filtros extends Periodo {
  barrio?: string;
  huevosMin?: number;
  huevosMax?: number;
}

/** Condición de rango de MongoDB, o nada si no se pide. */
const rango = (campo: string, min?: Date | number, max?: Date | number) =>
  min === undefined && max === undefined
    ? {}
    : { [campo]: { ...(min !== undefined && { $gte: min }), ...(max !== undefined && { $lte: max }) } };

/** La geobase sin cantones (la sembrada por defecto) es toda de Machala. */
const deCanton = (canton?: string) =>
  !canton ? {} : canton === 'Machala' ? { canton: { $in: [canton, null as unknown as string] } } : { canton };

/** $lookup de los focos del periodo. */
const unirFocos = (foreignField: 'barrio_id' | 'ovitrampa_id', { desde, hasta }: Periodo) => ({
  $lookup: { from: 'focos', localField: '_id', foreignField, pipeline: [{ $match: rango('fecha', desde, hasta) }], as: 'focos' },
});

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

  /** Acciones de control, con el nombre de su barrio, para la línea de tiempo del mapa. */
  intervenciones({ desde, hasta }: Periodo) {
    return this.bd.geolab
      .collection<Intervencion>('intervenciones')
      .aggregate<{ id: string; barrio_id: string; zona_id: string; barrio: string; canton: string; tipo: string; fecha: Date }>([
        { $match: rango('fecha', desde, hasta) },
        { $lookup: { from: 'barrios', localField: 'barrio_id', foreignField: '_id', as: 'barrio' } },
        { $sort: { fecha: 1, _id: 1 } },
        { $project: { _id: 0, id: '$_id', barrio_id: 1, zona_id: 1, barrio: { $first: '$barrio.nombre' }, canton: 1, tipo: 1, fecha: 1 } },
      ])
      .toArray();
  }

  /** Focos por barrio. Usa el barrio_id que la siembra materializó con $geoIntersects. */
  densidad(periodo: Periodo = {}) {
    const unir = (from: string) => ({ $lookup: { from, localField: '_id', foreignField: 'barrio_id', as: from } });
    return this.coleccion<Barrio>('barrios')
      .aggregate([
        unirFocos('barrio_id', periodo),
        unir('viviendas'),
        unir('ovitrampas'),
        {
          $project: {
            _id: 0,
            barrio_id: '$_id',
            nombre: 1,
            canton: 1,
            area_km2: 1,
            focos: { $size: '$focos' },
            viviendas: { $size: '$viviendas' },
            ovitrampas: { $size: '$ovitrampas' },
            // Ovitrampas con al menos un foco en el periodo (no es la «positiva» de las alertas)
            ovitrampas_con_focos: { $size: { $setUnion: ['$focos.ovitrampa_id', []] } },
            huevos: { $sum: '$focos.huevos' },
          },
        },
        {
          $addFields: {
            focos_por_km2: { $round: [{ $divide: ['$focos', '$area_km2'] }, 3] },
            huevos_por_km2: { $round: [{ $divide: ['$huevos', '$area_km2'] }, 3] },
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
  async intervencion(radio: number, canton?: string) {
    const focos = await this.coleccion<Foco>('focos').find(deCanton(canton)).sort({ _id: 1 }).toArray();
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

  /** Sin filtros devuelve toda la geobase; las ovitrampas llevan agregados de sus focos. */
  async geojson(capas: readonly Capa[], filtros: Filtros = {}) {
    const pares = await Promise.all(capas.map(async (c) => [c, await this.documentos(c, filtros)] as const));
    return coleccionGeoJson(Object.fromEntries(pares));
  }

  private documentos(capa: Capa, { barrio, desde, hasta, huevosMin, huevosMax }: Filtros): Promise<object[]> {
    const enBarrio = barrio ? { barrio_id: barrio } : {};
    const porHuevos = rango('huevos', huevosMin, huevosMax);
    if (capa === 'ovitrampas') {
      return this.coleccion<Ovitrampa>(capa)
        .aggregate([
          { $match: enBarrio },
          unirFocos('ovitrampa_id', { desde, hasta }),
          { $addFields: { focos: { $size: '$focos' }, huevos: { $sum: '$focos.huevos' } } },
          { $match: porHuevos },
          { $sort: { _id: 1 } },
        ])
        .toArray();
    }
    const condicion =
      capa === 'barrios' ? {} : capa === 'focos' ? { ...enBarrio, ...rango('fecha', desde, hasta), ...porHuevos } : enBarrio;
    return this.coleccion(capa).find(condicion).sort({ _id: 1 }).toArray();
  }
}
