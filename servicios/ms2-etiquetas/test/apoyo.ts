import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getDataSourceToken } from '@nestjs/typeorm';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import Redis from 'ioredis';
import request from 'supertest';
import { GenericContainer } from 'testcontainers';
import { DataSource } from 'typeorm';
import { AppModule, configurarApp } from '../src/app.module';
import { FirmaService } from '../src/etiquetas/firma.service';

const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';
const jwt = new JwtService({ secret: JWT_SECRET });

export const token = (rol: string, sub = '1') => `Bearer ${jwt.sign({ sub, email: 'x@test.ec', rol })}`;

/** Postgres y Redis reales, y la aplicación sobre ellos. */
export async function arrancar() {
  const [pg, redisC] = await Promise.all([
    new PostgreSqlContainer('postgis/postgis:16-3.4').start(),
    new GenericContainer('redis:7-alpine').withExposedPorts(6379).start(),
  ]);
  const redis = new Redis({ host: redisC.getHost(), port: redisC.getMappedPort(6379) });
  const apps: INestApplication[] = [];

  /** Otra instancia sobre las mismas bases, con variables distintas. */
  const crearApp = async (env: Record<string, string> = {}) => {
    const antes = { ...process.env };
    Object.assign(process.env, {
      DB_HOST: pg.getHost(),
      DB_PORT: String(pg.getPort()),
      TAG_DB_NAME: pg.getDatabase(),
      TAG_DB_USER: pg.getUsername(),
      TAG_DB_PASSWORD: pg.getPassword(),
      REDIS_HOST: redisC.getHost(),
      REDIS_PORT: String(redisC.getMappedPort(6379)),
      REDIS_PASSWORD: '',
      JWT_SECRET,
      TAG_HMAC_SECRET: 'clave-hmac-de-prueba-de-al-menos-32-bytes',
      TAG_BASE_URL: 'https://vt.ec',
      ...env,
    });
    try {
      const modulo = await Test.createTestingModule({ imports: [AppModule] }).compile();
      const app = modulo.createNestApplication();
      configurarApp(app);
      await app.init();
      apps.push(app);
      return app;
    } finally {
      process.env = antes;
    }
  };

  const app = await crearApp();
  return {
    app,
    crearApp,
    redis,
    ds: app.get<DataSource>(getDataSourceToken()),
    firma: app.get(FirmaService),
    http: (a: INestApplication = app) => request(a.getHttpServer()),
    /** Eventos de eventos:tags de un objeto, del más antiguo al más nuevo. */
    eventosDe: async (objetoId: string) =>
      (await redis.xrange('eventos:tags', '-', '+'))
        .map(([, c]) => Object.fromEntries(Array.from({ length: c.length / 2 }, (_, i) => [c[2 * i], c[2 * i + 1]])))
        .filter((e) => e.objeto_id === objetoId) as Record<string, string>[],
    cerrar: async () => {
      for (const a of apps) await a.close();
      redis.disconnect();
      await Promise.all([pg.stop(), redisC.stop()]);
    },
  };
}

export type Entorno = Awaited<ReturnType<typeof arrancar>>;

export const cuadrado = (lng: number, lat: number, lado: number) => ({
  type: 'Polygon',
  coordinates: [[[lng, lat], [lng + lado, lat], [lng + lado, lat + lado], [lng, lat + lado], [lng, lat]]],
});
