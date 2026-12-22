import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { esApiPropia, urlApi } from './api';
import { Sesion } from './sesion';

export const sesionInterceptor: HttpInterceptorFn = (req, next) => {
  const sesion = inject(Sesion);
  const router = inject(Router);
  const login = `${urlApi()}/api/auth/login`;
  if (!esApiPropia(req.url) || req.url === login) return next(req);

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
