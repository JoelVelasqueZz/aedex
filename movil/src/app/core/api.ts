import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';

/** Base de cada servicio: vacía en el navegador (proxy), absoluta en Android. */
export function urlApi(servicio: 'auth' | 'tag' | 'inspeccion'): string {
  return Capacitor.isNativePlatform() ? environment.nativo[servicio] : '';
}

export function esApiPropia(url: string): boolean {
  return (['auth', 'tag', 'inspeccion'] as const).some((s) => url.startsWith(`${urlApi(s)}/api/`));
}
