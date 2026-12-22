import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Config } from './config';
import { Sesion, motivoDe401 } from './sesion';

/** El token solo viaja a la API propia (nunca al proveedor de mapas). */
export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const config = inject(Config);
  if (!req.url.startsWith(config.api('/api/')) || req.url === config.api('/api/auth/login')) return next(req);

  const { token } = sesion;
  const conToken = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      // Una respuesta tardía del token anterior no cierra la sesión recién abierta
      if (e.status === 401 && token === sesion.token) sesion.expirar(motivoDe401(e.error));
      return throwError(() => e);
    }),
  );
};
