import { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import http from 'node:http';
import { AddressInfo, createServer } from 'node:net';
import { GenericContainer, StartedTestContainer } from 'testcontainers';
import { crearApp } from '../src/app';

export const JWT_SECRET = 'clave-jwt-de-prueba-de-al-menos-32-bytes';

const jwt = new JwtService({ secret: JWT_SECRET });
export const bearer = (rol = 'SUPERVISOR', expira: `${number}s` | `${number}h` = '1h') =>
  `Bearer ${jwt.sign({ sub: '7', email: 'x@test.ec', rol }, { expiresIn: expira })}`;

export const puertoLibre = () =>
  new Promise<number>((ok) => {
    const s = createServer().listen(0, '127.0.0.1', () => {
      const { port } = s.address() as AddressInfo;
      s.close(() => ok(port));
    });
  });

/** Puerto del host de Docker (las pruebas corren en un contenedor y no pueden consultarlo). */
export const puertoHost = () => 20_000 + Math.floor(Math.random() * 20_000);

/** Redis en un puerto fijo del host, para poder "tumbarlo" y volverlo a levantar en el mismo sitio. */
export const levantarRedis = (puerto: number): Promise<StartedTestContainer> =>
  new GenericContainer('redis:7-alpine').withExposedPorts({ container: 6379, host: puerto }).start();

export interface Falso {
  url: string;
  /** Peticiones recibidas, para comprobar qué llegó al servicio. */
  recibidas: { method: string; url: string; headers: http.IncomingHttpHeaders; bytes: number }[];
  /** Conexiones SSE abiertas ahora mismo. */
  sseAbiertas: () => number;
  cerrar(): Promise<void>;
}

/** Servicio falso: responde con lo que recibió. `?modo=` simula fallos. */
export async function servicioFalso(nombre: string): Promise<Falso> {
  const recibidas: Falso['recibidas'] = [];
  let sse = 0;
  const servidor = http.createServer((req, res) => {
    let bytes = 0;
    req.on('data', (c: Buffer) => (bytes += c.length));
    req.on('end', () => {
      recibidas.push({ method: req.method!, url: req.url!, headers: req.headers, bytes });
      const url = new URL(req.url!, 'http://falso');
      if (url.pathname === '/api/notificaciones/stream') {
        sse++;
        res.on('close', () => sse--);
        res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' });
        res.write('data: uno\n\n');
        setTimeout(() => res.write('data: dos\n\n'), 700);
        return;
      }
      const modo = url.searchParams.get('modo');
      if (modo === 'lento') return void setTimeout(() => res.end('tarde'), 1500);
      if (modo === 'roto') return void req.socket.end('esto no es HTTP\r\n\r\n');
      res.writeHead(200, { 'content-type': 'application/json', 'x-total-count': '42' });
      res.end(JSON.stringify({ servicio: nombre, url: req.url }));
    });
  });
  await new Promise<void>((ok) => servidor.listen(0, '127.0.0.1', ok));
  return {
    url: `http://127.0.0.1:${(servidor.address() as AddressInfo).port}`,
    recibidas,
    sseAbiertas: () => sse,
    cerrar: () =>
      new Promise<void>((ok) => {
        servidor.closeAllConnections();
        servidor.close(() => ok());
      }),
  };
}

export interface Gateway {
  url: string;
  app: INestApplication;
  cerrar(): Promise<void>;
}

export async function levantarGateway(env: Record<string, string>): Promise<Gateway> {
  Object.assign(process.env, { JWT_SECRET, REDIS_PASSWORD: '', ...env });
  const app = await crearApp();
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, app, cerrar: () => app.close() };
}

/** Reintenta `comprobar` hasta que deje de lanzar. */
export async function eventualmente<T>(comprobar: () => Promise<T> | T, ms = 15_000): Promise<T> {
  const limite = Date.now() + ms;
  for (;;) {
    try {
      return await comprobar();
    } catch (e) {
      if (Date.now() > limite) throw e;
      await new Promise((r) => setTimeout(r, 200));
    }
  }
}
