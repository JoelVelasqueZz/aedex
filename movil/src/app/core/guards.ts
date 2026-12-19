import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ROLES_CAMPO, ROL_CIUDADANO, Sesion } from './sesion';

/** Cada rol entra en su app; si llega a la otra, se le manda a la suya. */
const guardia = (permitidos: string[], otros: string[], destino: string): CanActivateFn => () => {
  const sesion = inject(Sesion);
  const router = inject(Router);
  const usuario = sesion.usuario();
  if (!usuario || (sesion.vencida() && navigator.onLine)) return router.createUrlTree(['/login']);
  if (permitidos.includes(usuario.rol)) return true;
  return router.createUrlTree([otros.includes(usuario.rol) ? destino : '/sin-acceso']);
};

export const rolGuard = guardia(ROLES_CAMPO, [ROL_CIUDADANO], '/ciudadano');
export const ciudadanoGuard = guardia([ROL_CIUDADANO], ROLES_CAMPO, '/ruta');
