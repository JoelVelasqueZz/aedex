import { Injectable, NotFoundException } from '@nestjs/common';
import { Trampa } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { OFICIALES, Parroquia, ParroquiaUrbana, URBANAS } from './carga';

const esUrbana = (codigo: string) => codigo.startsWith('u');

interface Conteo {
  ovitrampas: number;
  /** Activas con al menos una lectura en el periodo. */
  leidas: number;
  /** De las leídas, las que tuvieron huevos. */
  positivas: number;
  inspecciones: number;
  huevos: number;
}
const VACIO: Conteo = { ovitrampas: 0, leidas: 0, positivas: 0, inspecciones: 0, huevos: 0 };
const CAMPOS = Object.keys(VACIO) as (keyof Conteo)[];
const sumar = (a: Conteo, b: Conteo): Conteo => Object.fromEntries(CAMPOS.map((c) => [c, a[c] + b[c]])) as unknown as Conteo;

type Rotulo = Pick<Parroquia, '_id' | 'nombre' | 'canton'>;

/**
 * «Bellamaría (Balsas)» cuando el nombre se repite en otro cantón. Una cabecera y su parroquia urbana
 * del mismo nombre están en el mismo cantón: ahí se dice cuál es cuál.
 */
export function etiquetas(lista: Rotulo[]): Map<string, string> {
  const iguales = (p: Rotulo) => lista.filter((o) => o.nombre === p.nombre && o._id !== p._id);
  return new Map(
    lista.map((p) => {
      const otras = iguales(p);
      const detalle = otras.some((o) => o.canton !== p.canton) ? p.canton : otras.length ? (esUrbana(p._id) ? 'urbana' : 'cabecera') : '';
      return [p._id, detalle ? `${p.nombre} (${detalle})` : p.nombre];
    }),
  );
}

@Injectable()
export class ParroquiasService {
  constructor(private readonly bd: BaseDatos) {}

  private get oficiales() {
    return this.bd.db.collection<Parroquia>(OFICIALES);
  }

  private get urbanas() {
    return this.bd.db.collection<ParroquiaUrbana>(URBANAS);
  }

  private async todas(conMapa = false) {
    const projection = { geometria: 0, version: 0, ...(!conMapa && { geometria_mapa: 0 }) };
    const [oficiales, urbanas] = await Promise.all([
      this.oficiales.find({}, { projection }).sort({ canton: 1, _id: 1 }).toArray(),
      this.urbanas.find({}, { projection }).sort({ canton: 1, _id: 1 }).toArray(),
    ]);
    return { oficiales, urbanas, rotulos: etiquetas([...oficiales, ...urbanas]) };
  }

  /** Los códigos de la lista que no existen. */
  async desconocidas(codigos: string[]): Promise<string[]> {
    const [oficiales, urbanas] = await Promise.all([
      this.oficiales.distinct('_id', { _id: { $in: codigos } }),
      this.urbanas.distinct('_id', { _id: { $in: codigos } }),
    ]);
    const existen = new Set([...oficiales, ...urbanas]);
    return codigos.filter((c) => !existen.has(c));
  }

  private fuentes(oficiales: Parroquia[], urbanas: ParroquiaUrbana[]) {
    const [o] = oficiales;
    const [u] = urbanas;
    return {
      oficiales: o && { fuente: o.fuente, licencia: o.licencia, edicion: o.edicion },
      urbanas: u ? { fuente: u.fuente, licencia: u.licencia } : null,
    };
  }

  /** Para los selectores: sin geometrías. */
  async listar() {
    const { oficiales, urbanas, rotulos } = await this.todas();
    return {
      fuentes: this.fuentes(oficiales, urbanas),
      parroquias: oficiales.map((p) => ({
        codigo: p._id, nombre: p.nombre, etiqueta: rotulos.get(p._id)!, canton: p.canton, cabecera: p.cabecera, area_km2: p.area_km2,
        urbanas: urbanas
          .filter((u) => u.parroquia_id === p._id)
          .map((u) => ({ codigo: u._id, nombre: u.nombre, etiqueta: rotulos.get(u._id)!, ...(u.nota && { nota: u.nota }) })),
      })),
    };
  }

  /** Contornos simplificados para dibujar. `capa` distingue las dos fuentes. */
  async geojson() {
    const { oficiales, urbanas, rotulos } = await this.todas(true);
    const comun = (p: Parroquia | ParroquiaUrbana) => ({ nombre: p.nombre, etiqueta: rotulos.get(p._id)!, canton: p.canton });
    return {
      type: 'FeatureCollection' as const,
      fuentes: this.fuentes(oficiales, urbanas),
      features: [
        ...oficiales.map((p) => ({
          type: 'Feature' as const, id: p._id, geometry: p.geometria_mapa,
          properties: { capa: 'oficial', cabecera: p.cabecera, ...comun(p) },
        })),
        ...urbanas.map((p) => ({
          type: 'Feature' as const, id: p._id, geometry: p.geometria_mapa,
          properties: { capa: 'urbana', parroquia: p.parroquia_id, ...comun(p) },
        })),
      ],
    };
  }

  /** Condición sobre `trampas`. Una urbana es una parte de su oficial, nunca algo aparte. */
  condicion(codigo: string): Partial<Trampa> {
    return esUrbana(codigo) ? { urbana_id: codigo } : { parroquia_id: codigo };
  }

  /** Las ovitrampas de una parroquia, de cualquier estado: sus inspecciones se cuentan igual. */
  idsDeTrampas(codigo: string): Promise<string[]> {
    return this.bd.db.collection<Trampa>('trampas').distinct('_id', this.condicion(codigo)) as Promise<string[]>;
  }

  /**
   * Los reportes de una parroquia, con $geoWithin sobre su índice 2dsphere. Los de ubicación
   * aproximada se dejan fuera: su punto es el centro del cantón o la última posición conocida.
   */
  async enParroquia(codigo: string) {
    const coleccion = this.bd.db.collection<Parroquia>(esUrbana(codigo) ? URBANAS : OFICIALES);
    const p = await coleccion.findOne({ _id: codigo }, { projection: { geometria: 1 } });
    if (!p) throw new NotFoundException('Parroquia no encontrada');
    return { ubicacion: { $geoWithin: { $geometry: p.geometria } }, ubicacion_aproximada: { $ne: true } };
  }

  /**
   * Conteos por parroquia. Cantón y provincia salen de sumar las oficiales; `urbanas` detalla
   * una parte de su parroquia y no se suma.
   */
  async resumen({ desde, hasta }: { desde?: Date; hasta?: Date }) {
    const { oficiales, urbanas, rotulos } = await this.todas();
    const fecha = (desde || hasta) && { timestamp: { ...(desde && { $gte: desde }), ...(hasta && { $lt: hasta }) } };
    const filas = await this.bd.db
      .collection<Trampa>('trampas')
      .aggregate<{ _id: { p?: string; u?: string } } & Conteo>([
        { $match: { tipo: 'OVITRAMPA' } },
        {
          $lookup: {
            from: 'inspecciones', localField: '_id', foreignField: 'objeto_id', as: 'lecturas',
            pipeline: [{ $match: fecha ?? {} }, { $group: { _id: null, n: { $sum: 1 }, huevos: { $sum: '$formulario.huevos' } } }],
          },
        },
        { $set: { lecturas: { $first: '$lecturas' }, activa: { $eq: ['$estado', 'ACTIVO'] } } },
        {
          $group: {
            _id: { p: '$parroquia_id', u: '$urbana_id' },
            ovitrampas: { $sum: { $cond: ['$activa', 1, 0] } },
            leidas: { $sum: { $cond: [{ $and: ['$activa', { $gt: ['$lecturas.n', 0] }] }, 1, 0] } },
            positivas: { $sum: { $cond: [{ $and: ['$activa', { $gt: ['$lecturas.huevos', 0] }] }, 1, 0] } },
            inspecciones: { $sum: { $ifNull: ['$lecturas.n', 0] } },
            huevos: { $sum: { $ifNull: ['$lecturas.huevos', 0] } },
          },
        },
      ])
      .toArray();
    const total = (condicion: (id: { p?: string; u?: string }) => boolean) =>
      filas.filter((f) => condicion(f._id)).reduce<Conteo>((s, f) => sumar(s, f), VACIO);

    const parroquias = oficiales.map((p) => ({
      codigo: p._id, etiqueta: rotulos.get(p._id)!, canton: p.canton, ...total((id) => id.p === p._id),
      urbanas: urbanas
        .filter((u) => u.parroquia_id === p._id)
        .map((u) => ({ codigo: u._id, etiqueta: rotulos.get(u._id)!, ...total((id) => id.u === u._id) })),
    }));
    const suma = (lista: Conteo[]) => lista.reduce<Conteo>((s, x) => sumar(s, x), VACIO);
    return {
      parroquias,
      cantones: [...new Set(oficiales.map((p) => p.canton))].map((canton) => ({ canton, ...suma(parroquias.filter((p) => p.canton === canton)) })),
      total: suma(parroquias),
      /** Fuera de El Oro o sin parroquia: aparte, para que la diferencia se vea. */
      sin_parroquia: total((id) => !id.p),
    };
  }
}
