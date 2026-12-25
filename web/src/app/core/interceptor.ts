import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Config } from './config';
import { Sesion, motivoDe401 } from './sesion';

/** Dan la sesión: van sin token, y un 401 suyo no es que la sesión haya terminado. */
const ACCESOS = [
  '/api/auth/login',
  '/api/auth/google',
  '/api/auth/google/inicio',
  // Segundo paso del ingreso: llevan su ticket, no un token
  '/api/auth/segundo-factor',
  '/api/auth/segundo-factor/alta',
  '/api/auth/segundo-factor/alta/confirmar',
];

/** El token solo viaja a la API propia (nunca al proveedor de mapas). */
export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const config = inject(Config);
  if (!req.url.startsWith(config.api('/api/')) || ACCESOS.some((a) => req.url === config.api(a))) return next(req);

  const { token } = sesion;
  const conToken = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      // Ni una respuesta tardía del token anterior ni una petición que salió sin token cierran la sesión
      if (e.status === 401 && token && token === sesion.token) sesion.expirar(motivoDe401(e.error));
      return throwError(() => e);
    }),
  );
};
