import { OnApplicationShutdown } from '@nestjs/common';
import { Db, MongoClient } from 'mongodb';
import { Config } from '../config';
import { prepararEsquema } from './esquema';

export class BaseDatos implements OnApplicationShutdown {
  private constructor(
    private readonly cliente: MongoClient,
    readonly db: Db,
  ) {}

  static async conectar(config: Config): Promise<BaseDatos> {
    const cliente = await new MongoClient(config.mongo.uri).connect();
    const db = cliente.db(config.mongo.base);
    await prepararEsquema(db);
    return new BaseDatos(cliente, db);
  }

  async onApplicationShutdown(): Promise<void> {
    await this.cliente.close();
  }
}
