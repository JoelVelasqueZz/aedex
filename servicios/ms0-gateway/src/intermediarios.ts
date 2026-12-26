import { Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { NextFunction, Request, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import { ClientRequest } from 'node:http';
import { randomUUID } from 'node:crypto';
import { Config } from './config';
import { Cortes, Emision } from './corte';
import { AlmacenRedis, Contador } from './limite';
import { buscarRuta, Ruta } from './rutas';

export type Peticion = Request & {
  ruta?: Ruta;
  correlacion: string;
  proxyReq?: ClientRequest;
  /** El cuerpo superó el máximo y ya se respondió 413. */
  excedido?: boolean;
  /** El servicio superó el tiempo de espera. */
  vencido?: boolean;
};

type Intermediario = (req: Peticion, res: Response, next: NextFunction) => void;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Dan una sesión: van sin token y cuentan en el límite estricto. */
const ACCESOS = [
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/google',
  // Segundo paso del ingreso: llevan su propio ticket, que no es un token
  '/api/auth/segundo-factor',
  '/api/auth/segundo-factor/alta',
  '/api/auth/segundo-factor/alta/confirmar',
];
/** El inicio de Google solo entrega el identificador público y un nonce; lo pide cada pantalla de entrada. */
const SIN_TOKEN = [...ACCESOS, '/api/auth/google/inicio'];
/** La contesta el propio gateway; con las variantes que Express también acepta. */
const RUTA_CONFIG = /^\/api\/config(\/movil)?\/?$/i;

const esAcceso = (req: Peticion) => req.method === 'POST' && ACCESOS.includes(req.path);
const esLectura = (req: Peticion) => req.method === 'GET' || req.method === 'HEAD';
const vaSinToken = (req: Peticion) =>
  (req.method === 'POST' && SIN_TOKEN.includes(req.path)) || (!!req.ruta?.publica && esLectura(req));

export function responder(req: Peticion, res: Response, status: number, error: string, codigo?: string): void {
  if (res.headersSent) return;
  res.status(status).json({
    statusCode: status,
    error,
    ...(codigo && { codigo }),
    ...(req.ruta && { servicio: `${req.ruta.servicio}-service` }),
    correlacion: req.correlacion,
  });
}

/**
 * Id de correlación y una línea de log por petición. Sin query, cuerpo,
 * cabeceras ni IP: nada de tokens ni datos personales.
 */
export function registro(): Intermediario {
  const log = new Logger('Peticion');
  return (req, res, next) => {
    const recibido = req.get('x-correlation-id') ?? '';
    req.correlacion = UUID.test(recibido) ? recibido : randomUUID();
    req.headers['x-correlation-id'] = req.correlacion;
    res.setHeader('X-Correlation-Id', req.correlacion);
    req.ruta = buscarRuta(req.path);

    const inicio = Date.now();
    const { method, path } = req;
    res.on('close', () => {
      if (path === '/health') return;
      const destino = req.ruta ? `${req.ruta.servicio}-service` : '-';
      log.log(`${method} ${path} -> ${destino} ${res.statusCode} ${Date.now() - inicio}ms cid=${req.correlacion}`);
    });
    next();
  };
}

export function limites(config: Config, contador: Contador): Intermediario[] {
  const limite = (nombre: string, maximo: number, aplica: (req: Peticion) => boolean) =>
    rateLimit({
      windowMs: 60_000,
      limit: maximo,
      store: new AlmacenRedis(contador, nombre),
      standardHeaders: 'draft-8',
      legacyHeaders: false,
      identifier: nombre,
      requestPropertyName: `limite_${nombre}`,
      skip: (req) => !aplica(req as Peticion),
      handler: (req, res) => responder(req as Peticion, res, 429, 'Demasiadas peticiones; espera un minuto'),
    }) as unknown as Intermediario;

  return [
    limite('login', config.limiteLoginPorMin, (req) => !!req.ruta && esAcceso(req)),
    limite('publico', config.limitePublicoPorMin, (req) => !!req.ruta?.publica),
    limite('general', config.limitePorMin, (req) => !!req.ruta || RUTA_CONFIG.test(req.path)),
  ];
}

/**
 * Primera barrera: rechaza tokens ausentes, falsos, vencidos o anteriores al corte de esa
 * persona (desactivada o con otro rol). Va 401 y no 403 a propósito: con un 401 la app móvil
 * pausa su cola; con un 403 la daría por rechazada. La cabecera pasa intacta y cada servicio
 * vuelve a validar el token y el rol.
 */
export function token(jwt: JwtService, cortes: Cortes): Intermediario {
  return (req, res, next) => {
    if (!req.ruta || vaSinToken(req)) return next();
    const [tipo, valor] = (req.headers.authorization ?? '').split(' ');
    if (tipo !== 'Bearer' || !valor) return responder(req, res, 401, 'Falta el token');
    jwt.verifyAsync<Emision & { rol?: string }>(valor).then(
      async (claims) => {
        if (await cortes.cortado(claims)) return responder(req, res, 401, 'Tu cuenta cambió. Entra de nuevo', 'CUENTA_CAMBIADA');
        const { rol } = claims;
        const permitidos = esLectura(req) ? req.ruta!.roles : (req.ruta!.escritura ?? req.ruta!.roles);
        if (permitidos && !permitidos.includes(rol ?? '')) return responder(req, res, 403, 'Su rol no tiene acceso');
        next();
      },
      () => responder(req, res, 401, 'Token inválido o vencido'),
    );
  };
}

/** Debe ir justo antes del proxy: cuenta los bytes mientras pasan. */
export function tamano(maximo: number): Intermediario {
  const rechazar = (req: Peticion, res: Response) => {
    responder(req, res, 413, 'El cuerpo de la petición es demasiado grande');
    req.resume(); // descarta lo que falte por llegar
  };
  return (req, res, next) => {
    if (!req.ruta) return next();
    const declarado = Number(req.headers['content-length']);
    if (declarado > maximo) return rechazar(req, res);
    if (req.headers['transfer-encoding']) {
      let total = 0;
      req.pause(); // que no fluya hasta que el proxy lo conecte
      req.on('data', (trozo: Buffer) => {
        total += trozo.length;
        if (total <= maximo || req.excedido) return;
        req.excedido = true;
        req.unpipe();
        rechazar(req, res);
        req.proxyReq?.destroy();
      });
    }
    next();
  };
}
