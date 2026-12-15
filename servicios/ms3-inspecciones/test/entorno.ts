import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb';
import Redis from 'ioredis';
import { Db, MongoClient } from 'mongodb';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { AppModule, configurarApp } from '../src/app.module';

export const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';

const jwt = new JwtService({ secret: JWT_SECRET });
export const bearer = (rol: string, sub = '7') => `Bearer ${jwt.sign({ sub, email: 'x@test.ec', rol })}`;

export interface Entorno {
  redis: Redis;
  db: Db;
  geolab: Db;
  /** Levanta la aplicación contra los contenedores; `extra` sobrescribe variables. */
  iniciar(extra?: Record<string, string>): Promise<INestApplication>;
  cerrar(): Promise<void>;
}

export async function crearEntorno(): Promise<Entorno> {
  const [mongo, redisC]: [StartedMongoDBContainer, StartedTestContainer] = await Promise.all([
    new MongoDBContainer('mongo:8').start(),
    new GenericContainer('redis:7-alpine').withExposedPorts(6379).start(),
  ]);
  const uri = `${mongo.getConnectionString()}?directConnection=true`;
  const redis = new Redis({ host: redisC.getHost(), port: redisC.getMappedPort(6379) });
  const cliente = await new MongoClient(uri).connect();
  Object.assign(process.env, {
    INSPECTION_MONGO_URI: uri,
    INSPECTION_DB_NAME: 'inspection_db',
    GEOLAB_DB_NAME: 'vectortrack_geolab',
    REDIS_HOST: redisC.getHost(),
    REDIS_PORT: String(redisC.getMappedPort(6379)),
    REDIS_PASSWORD: '',
    JWT_SECRET,
  });
  const apps: INestApplication[] = [];
  return {
    redis,
    db: cliente.db('inspection_db'),
    geolab: cliente.db('vectortrack_geolab'),
    async iniciar(extra = {}) {
      Object.assign(process.env, extra);
      const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
      const app = modulo.createNestApplication();
      configurarApp(app);
      await app.init();
      apps.push(app);
      return app;
    },
    async cerrar() {
      for (const app of apps) await app.close().catch(() => undefined);
      redis.disconnect();
      await cliente.close();
      await Promise.all([mongo.stop(), redisC.stop()]);
    },
  };
}

/** Reintenta `comprobar` hasta que deje de lanzar (para efectos asíncronos). */
export async function eventualmente<T>(comprobar: () => Promise<T>, ms = 15_000): Promise<T> {
  const limite = Date.now() + ms;
  for (;;) {
    try {
      return await comprobar();
    } catch (e) {
      if (Date.now() > limite) throw e;
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}
