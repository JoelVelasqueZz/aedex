import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { MongoDBContainer, StartedMongoDBContainer } from '@testcontainers/mongodb';
import Redis from 'ioredis';
import { Db, MongoClient } from 'mongodb';
import { AddressInfo } from 'node:net';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { AppModule, configurarApp } from '../src/app.module';

export const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';

const jwt = new JwtService({ secret: JWT_SECRET });
export const bearer = (rol: string, expira: `${number}s` | `${number}h` = '1h') =>
  `Bearer ${jwt.sign({ sub: '7', email: 'x@test.ec', rol }, { expiresIn: expira })}`;

export interface Entorno {
  redis: Redis;
  db: Db;
  /** Levanta la aplicación escuchando en un puerto libre (el SSE necesita HTTP real). */
  iniciar(): Promise<{ app: INestApplication; url: string }>;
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
    NOTIFICATION_MONGO_URI: uri,
    NOTIFICATION_DB_NAME: 'notification_db',
    REDIS_HOST: redisC.getHost(),
    REDIS_PORT: String(redisC.getMappedPort(6379)),
    REDIS_PASSWORD: '',
    REINTENTO_MS: '100',
    JWT_SECRET,
  });
  const apps: INestApplication[] = [];
  return {
    redis,
    db: cliente.db('notification_db'),
    async iniciar() {
      const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
      const app = modulo.createNestApplication();
      configurarApp(app);
      await app.listen(0, '127.0.0.1');
      apps.push(app);
      const { port } = app.getHttpServer().address() as AddressInfo;
      return { app, url: `http://127.0.0.1:${port}` };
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
