import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';

/**
 * Base de la API: la app solo habla con el gateway. Vacía en el navegador (las rutas son
 * relativas y las resuelve proxy.conf.js o nginx) y absoluta en Android (`environment.gateway`).
 */
export function urlApi(): string {
  return Capacitor.isNativePlatform() ? environment.gateway : '';
}

export function esApiPropia(url: string): boolean {
  return url.startsWith(`${urlApi()}/api/`);
}
