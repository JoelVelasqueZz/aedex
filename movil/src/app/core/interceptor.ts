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

  const conToken = sesion.token ? req.clone({ setHeaders: { Authorization: `Bearer ${sesion.token}` } }) : req;
  return next(conToken).pipe(
    catchError((e: HttpErrorResponse) => {
      if (e.status === 401) {
        sesion.expirada.set(true);
        void sesion.salir();
        void router.navigateByUrl('/login');
      }
      return throwError(() => e);
    }),
  );
};
