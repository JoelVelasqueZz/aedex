import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Capacitor } from '@capacitor/core';
import { Bienvenida } from './bienvenida';
import { instalada } from './plataforma-web';
import { ROLES_CAMPO, ROL_CIUDADANO, Sesion } from './sesion';

/** Cada rol entra en su app; si llega a la otra, se le manda a la suya. */
const guardia = (permitidos: string[], otros: string[], destino: string): CanActivateFn => () => {
  const sesion = inject(Sesion);
  const router = inject(Router);
  const usuario = sesion.usuario();
  if (usuario && sesion.vencida() && navigator.onLine) sesion.expirada.set(true);
  if (!usuario || (sesion.vencida() && navigator.onLine)) return router.createUrlTree(['/login']);
  if (permitidos.includes(usuario.rol)) return true;
  return router.createUrlTree([otros.includes(usuario.rol) ? destino : '/sin-acceso']);
};

export const rolGuard = guardia(ROLES_CAMPO, [ROL_CIUDADANO], '/ciudadano');
export const ciudadanoGuard = guardia([ROL_CIUDADANO], ROLES_CAMPO, '/ruta');

/** Roles que revisan reportes y ven métricas. */
export const ROLES_SUPERVISION = ['SUPERVISOR', 'ADMIN'];

/** Revisión y Métricas son solo de supervisión y administración; el resto vuelve a su inicio. */
export const supervisionGuard: CanActivateFn = () => {
  const usuario = inject(Sesion).usuario();
  return usuario && ROLES_SUPERVISION.includes(usuario.rol) ? true : inject(Router).createUrlTree(['/ruta']);
};

/** El inicio de cada rol de la app de campo: supervisión entra por la bandeja, el técnico por «Hoy». */
export const inicioCampoGuard: CanActivateFn = () => {
  const usuario = inject(Sesion).usuario();
  return inject(Router).createUrlTree([usuario && ROLES_SUPERVISION.includes(usuario.rol) ? '/revision' : '/ruta']);
};

/** La primera vez que se abre la app, antes del login, van las tres pantallas de bienvenida. */
export const bienvenidaGuard: CanActivateFn = () => {
  const bienvenida = inject(Bienvenida);
  return bienvenida.vista() ? true : inject(Router).createUrlTree(['/bienvenida']);
};

/** La entrada y el registro son para quien no ha entrado: con la sesión abierta, cada rol va a su inicio. */
export const sinSesionGuard: CanActivateFn = () => {
  const sesion = inject(Sesion);
  const usuario = sesion.usuario();
  // Vencida y con señal hay que volver a entrar, como en rolGuard
  if (!usuario || (sesion.vencida() && navigator.onLine)) return true;
  const inicio = usuario.rol === ROL_CIUDADANO ? '/ciudadano' : ROLES_CAMPO.includes(usuario.rol) ? '/' : '/sin-acceso';
  return inject(Router).createUrlTree([inicio]);
};

/** Cualquier persona con sesión (la bandeja de avisos es de todos los roles). */
export const sesionGuard: CanActivateFn = () => {
  const sesion = inject(Sesion);
  return sesion.usuario() ? true : inject(Router).createUrlTree(['/login']);
};

/** Los pasos para añadirla al inicio: en la APK, o abierta ya desde la pantalla de inicio, no hay nada que instalar. */
export const porInstalarGuard: CanActivateFn = () =>
  Capacitor.isNativePlatform() || instalada() ? inject(Router).createUrlTree(['/']) : true;
