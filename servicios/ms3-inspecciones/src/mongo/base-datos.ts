import { OnApplicationShutdown } from '@nestjs/common';
import { Db, MongoClient } from 'mongodb';
import { Config } from '../config';
import { prepararGeolab } from '../geolab/esquema';
import { cargarParroquias } from '../parroquias/carga';
import { prepararEsquema } from './esquema';

export class BaseDatos implements OnApplicationShutdown {
  private constructor(
    private readonly cliente: MongoClient,
    readonly db: Db,
    /** Laboratorio geográfico con datos simulados; base aparte. */
    readonly geolab: Db,
  ) {}

  static async conectar(config: Config): Promise<BaseDatos> {
    const cliente = await new MongoClient(config.mongo.uri).connect();
    const db = cliente.db(config.mongo.base);
    await prepararEsquema(db);
    await cargarParroquias(db, config.parroquias.carpeta, config.parroquias.urbanas);
    const geolab = cliente.db(config.mongo.geolab);
    await prepararGeolab(geolab);
    return new BaseDatos(cliente, db, geolab);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.cliente.close();
  }
}
