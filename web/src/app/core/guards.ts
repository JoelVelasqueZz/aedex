import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router } from '@angular/router';
import { Sesion } from './sesion';

export const conSesion: CanActivateFn = (_ruta, estado) => {
  const sesion = inject(Sesion);
  if (sesion.vencida()) sesion.usar(null);
  return sesion.usuario() ? true : inject(Router).createUrlTree(['/login'], { queryParams: { volver: estado.url } });
};

/** La portada pública ocupa `/` solo si no hay nadie dentro; con sesión, `/` sigue siendo el Resumen. */
export const sinSesion: CanMatchFn = () => !inject(Sesion).usuario();

export const soloAdmin: CanActivateFn = () =>
  inject(Sesion).usuario()?.rol === 'ADMIN' || inject(Router).createUrlTree(['/sin-acceso']);
