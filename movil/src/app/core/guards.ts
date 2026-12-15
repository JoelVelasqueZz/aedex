import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { ROLES_CAMPO, Sesion } from './sesion';

export const rolGuard: CanActivateFn = () => {
  const sesion = inject(Sesion);
  const router = inject(Router);
  const usuario = sesion.usuario();
  if (!usuario || (sesion.vencida() && navigator.onLine)) return router.createUrlTree(['/login']);
  if (!ROLES_CAMPO.includes(usuario.rol)) return router.createUrlTree(['/sin-acceso']);
  return true;
};
