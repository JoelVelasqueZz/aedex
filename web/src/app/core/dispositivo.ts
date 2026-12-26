import { InjectionToken } from '@angular/core';
import type { ConfigApp } from './config';

export type Dispositivo = 'android' | 'iphone' | 'computadora';

/** La misma regla que la app (movil/src/app/core/plataforma-web.ts). */
export function dispositivoDe(n: Pick<Navigator, 'userAgent' | 'maxTouchPoints'>): Dispositivo {
  // El iPad se presenta como un Mac: lo delata que tiene pantalla táctil
  if (/iPhone|iPad|iPod/.test(n.userAgent) || (/Macintosh/.test(n.userAgent) && n.maxTouchPoints > 1)) return 'iphone';
  return /Android/.test(n.userAgent) ? 'android' : 'computadora';
}

export const DISPOSITIVO = new InjectionToken<Dispositivo>('DISPOSITIVO', { factory: () => dispositivoDe(navigator) });
/** Salir a otra dirección; en las pruebas se cambia. */
export const IR_A = new InjectionToken<(url: string) => void>('IR_A', { factory: () => (url) => location.assign(url) });

export interface Instalacion {
  /** `apk`: se descarga. `web`: se abre la app y ella enseña a añadirla al inicio. `qr`: se pasa al celular. */
  tipo: 'apk' | 'web' | 'qr';
  url: string;
}

/** Lo que recibe cada aparato con lo que haya publicado. Sin nada para él, no se ofrece. */
export function instalacionPara(d: Dispositivo, { appUrl, apkUrl }: Pick<ConfigApp, 'appUrl' | 'apkUrl'>, origen = location.origin): Instalacion | null {
  if (d === 'computadora') return appUrl || apkUrl ? { tipo: 'qr', url: `${origen}/instalar` } : null;
  if (d === 'android' && apkUrl) return { tipo: 'apk', url: apkUrl };
  return appUrl ? { tipo: 'web', url: `${appUrl.replace(/\/+$/, '')}/instalar` } : null;
}
