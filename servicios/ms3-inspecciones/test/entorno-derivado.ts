import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MongoDBContainer } from '@testcontainers/mongodb';
import Redis from 'ioredis';
import { MongoClient } from 'mongodb';
import { GenericContainer } from 'testcontainers';
import { AppModule, configurarApp } from '../src/app.module';
import { JWT_SECRET, eventualmente } from './entorno';

/**
 * Como `crearEntorno`, pero con Redis en un puerto fijo y persistencia AOF, para poder
 * apagarlo y reiniciar el contenedor sin perder ni la dirección ni los datos.
 */
export async function crearEntornoDerivado() {
  const puerto = 20_000 + Math.floor(Math.random() * 20_000);
  const [mongo, redisC] = await Promise.all([
    new MongoDBContainer('mongo:8').start(),
    new GenericContainer('redis:7-alpine')
      .withExposedPorts({ container: 6379, host: puerto })
      .withCommand(['redis-server', '--appendonly', 'yes', '--appendfsync', 'always'])
      .start(),
  ]);
  const uri = `${mongo.getConnectionString()}?directConnection=true`;
  const redis = new Redis({ host: redisC.getHost(), port: puerto, maxRetriesPerRequest: null });
  redis.on('error', () => undefined);
  const cliente = await new MongoClient(uri).connect();
  Object.assign(process.env, {
    INSPECTION_MONGO_URI: uri,
    INSPECTION_DB_NAME: 'inspection_db',
    GEOLAB_DB_NAME: 'vectortrack_geolab',
    REDIS_HOST: redisC.getHost(),
    REDIS_PORT: String(puerto),
    REDIS_PASSWORD: '',
    JWT_SECRET,
  });
  const apps: INestApplication[] = [];
  return {
    redis,
    db: cliente.db('inspection_db'),
    async iniciar(extra: Record<string, string> = {}) {
      Object.assign(process.env, extra);
      const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
      const app = modulo.createNestApplication();
      configurarApp(app);
      await app.init();
      apps.push(app);
      return app;
    },
    /** Apaga el servidor Redis: el contenedor se detiene. */
    async apagarRedis() {
      await redisC.exec(['redis-cli', 'shutdown']).catch(() => undefined);
      await eventualmente(async () => {
        if (redis.status === 'ready') throw new Error('Redis sigue arriba');
      });
    },
    /** Reinicia el mismo contenedor. */
    async reiniciarRedis() {
      await redisC.restart();
      await eventualmente(async () => {
        await redis.ping();
      });
    },
    async cerrar() {
      for (const app of apps) await app.close().catch(() => undefined);
      redis.disconnect();
      await cliente.close();
      await Promise.all([mongo.stop(), redisC.stop()]);
    },
  };
}

export type EntornoDerivado = Awaited<ReturnType<typeof crearEntornoDerivado>>;
