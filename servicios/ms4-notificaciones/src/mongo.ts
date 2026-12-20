import { OnApplicationShutdown } from '@nestjs/common';
import { Db, MongoClient, ObjectId } from 'mongodb';
import { REGLAS_POR_INSPECCION, REGLA_ZONA, Regla, Severidad } from './alertas/reglas';
import { Config } from './config';

export interface Alerta {
  _id: ObjectId;
  regla: Regla;
  severidad: Severidad;
  zona_id: string;
  /** Inspección que originó la alerta (en la de zona, la que completó el mínimo). */
  inspeccion_id: string;
  objeto_id?: string;
  huevos?: number;
  /** Solo ZONA_REINCIDENTE: ovitrampas distintas y semana ISO de la ventana. */
  ovitrampas?: number;
  semana?: string;
  ocurrida_en: Date;
  creada_en: Date;
  /** Ya se anunció por Pub/Sub y en eventos:alertas. */
  publicada: boolean;
  /** Solo en los datos de demostración; no sale por la API. */
  lote?: string;
}

/** Inspecciones de ovitrampa con huevos, para la ventana móvil de cada zona. */
export interface Positiva {
  _id: string;
  zona_id: string;
  objeto_id: string;
  ocurrida_en: Date;
  lote?: string;
}

/** Base propia del servicio: nadie más la lee. */
export class BaseDatos implements OnApplicationShutdown {
  private constructor(
    private readonly cliente: MongoClient,
    readonly db: Db,
  ) {}

  get alertas() {
    return this.db.collection<Alerta>('alertas');
  }

  get positivas() {
    return this.db.collection<Positiva>('positivas');
  }

  static async conectar(config: Config): Promise<BaseDatos> {
    const cliente = await new MongoClient(config.mongo.uri).connect();
    const bd = new BaseDatos(cliente, cliente.db(config.mongo.base));
    await bd.alertas.createIndexes([
      // Una alerta por inspección y regla, aunque el evento llegue varias veces
      {
        key: { inspeccion_id: 1, regla: 1 },
        unique: true,
        partialFilterExpression: { regla: { $in: [...REGLAS_POR_INSPECCION] } },
      },
      // Una alerta de zona por zona y semana ISO
      { key: { zona_id: 1, semana: 1, regla: 1 }, unique: true, partialFilterExpression: { regla: REGLA_ZONA } },
      { key: { creada_en: -1, _id: -1 } },
      { key: { zona_id: 1, creada_en: -1 } },
    ]);
    await bd.positivas.createIndexes([
      { key: { zona_id: 1, ocurrida_en: 1 } },
      { key: { ocurrida_en: 1 }, expireAfterSeconds: 30 * 86_400 },
    ]);
    return bd;
  }

  async onApplicationShutdown(): Promise<void> {
    await this.cliente.close();
  }
}
