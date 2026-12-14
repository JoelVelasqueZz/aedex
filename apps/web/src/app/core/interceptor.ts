import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { Config } from './config';
import { Sesion } from './sesion';

/** El token solo viaja a la API propia (nunca al proveedor de mapas). */
export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const config = inject(Config);
  if (!req.url.startsWith(config.api('/api/')) || req.url === config.api('/api/auth/login')) return next(req);

  const conToken = sesion.token ? req.clone({ setHeaders: { Authorization: `Bearer ${sesion.token}` } }) : req;
  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === 401) sesion.expirar();
      return throwError(() => e);
    }),
  );
};
