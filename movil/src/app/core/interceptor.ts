import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { esApiPropia, urlApi } from './api';
import { Sesion } from './sesion';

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

export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const router = inject(Router);
  if (!esApiPropia(req.url) || ACCESOS.some((a) => req.url === `${urlApi()}${a}`)) return next(req);

  const { token } = sesion;
  const conToken = token ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } }) : req;
  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      // Ni una respuesta tardía del token anterior ni una petición que salió sin token cierran la sesión
      if (e.status === 401 && token && token === sesion.token) {
        sesion.expirada.set(true);
        sesion.cambiada.set(e.error?.codigo === 'CUENTA_CAMBIADA');
        void sesion.salir();
        void router.navigateByUrl('/login');
      }
      return throwError(() => e);
    }),
  );
};
