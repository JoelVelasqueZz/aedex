import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Sesion } from './sesion';

export const conSesion: CanActivateFn = (_ruta, estado) => {
  const sesion = inject(Sesion);
  if (sesion.vencida()) sesion.usar(null);
  return sesion.usuario() ? true : inject(Router).createUrlTree(['/login'], { queryParams: { volver: estado.url } });
};

export const soloAdmin: CanActivateFn = () =>
  inject(Sesion).usuario()?.rol === 'ADMIN' || inject(Router).createUrlTree(['/sin-acceso']);
