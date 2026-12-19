import { NextFunction, Response } from 'express';
import { createProxyMiddleware } from 'http-proxy-middleware';
import { Config } from './config';
import { Peticion, responder } from './intermediarios';
import { RUTA_SSE } from './rutas';

/** Errores de conexión: el servicio está apagado o inalcanzable. */
const CAIDO = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT'];

export function proxy(config: Config) {
  const crear = (destino: string) =>
    createProxyMiddleware<Peticion, Response>({
      target: destino,
      changeOrigin: true,
      // Añade la IP que ve el gateway al final de X-Forwarded-For
      xfwd: true,
      on: {
        proxyReq(proxyReq, req, res) {
          req.proxyReq = proxyReq;
          if (req.excedido) return void proxyReq.destroy();
          if (req.path !== RUTA_SSE) {
            proxyReq.setTimeout(config.timeoutMs, () => {
              req.vencido = true;
              proxyReq.destroy(new Error('tiempo de espera agotado'));
            });
          }
          // Si el cliente se va, se cierra también la conexión con el servicio (SSE)
          res.on('close', () => {
            if (!res.writableFinished) proxyReq.destroy();
          });
        },
        proxyRes(proxyRes, _req, res) {
          // El servicio se cortó a mitad de respuesta: que el cliente se entere
          proxyRes.on('aborted', () => res.destroy());
        },
        error(error, req, res) {
          const respuesta = res as Response;
          if (respuesta.writableEnded || respuesta.destroyed) return;
          if (respuesta.headersSent) return void respuesta.destroy();
          const codigo = (error as NodeJS.ErrnoException).code ?? '';
          if (req.vencido) return responder(req, respuesta, 504, 'El servicio tardó demasiado en responder');
          if (CAIDO.includes(codigo)) return responder(req, respuesta, 503, 'El servicio no está disponible');
          responder(req, respuesta, 502, 'El servicio respondió de forma incorrecta');
        },
      },
    });

  const destinos = Object.fromEntries(
    Object.entries(config.servicios).map(([nombre, url]) => [nombre, crear(url)]),
  );

  return (req: Peticion, res: Response, next: NextFunction) => {
    if (!req.ruta) return next();
    delete req.headers.cookie; // las APIs usan Bearer; las cookies de localhost rompen Tomcat
    delete req.headers.expect; // con Expect, http-proxy no avisa de la petición saliente
    void destinos[req.ruta.servicio](req, res, next);
  };
}
