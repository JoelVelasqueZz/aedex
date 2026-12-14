import { Config } from './config';

export interface Ruta {
  prefijo: string;
  servicio: keyof Config['servicios'];
}

/** Los prefijos son los que ya exponen los servicios: la ruta no se reescribe. */
export const RUTAS: Ruta[] = [
  { prefijo: '/api/auth', servicio: 'auth' },
  { prefijo: '/api/zonas', servicio: 'tag' },
  { prefijo: '/api/objetos', servicio: 'tag' },
  { prefijo: '/api/etiquetas', servicio: 'tag' },
  { prefijo: '/api/inspecciones', servicio: 'inspection' },
  { prefijo: '/api/trampas', servicio: 'inspection' },
  { prefijo: '/api/geolab', servicio: 'inspection' },
  { prefijo: '/api/notificaciones', servicio: 'notification' },
];

/** Conexión permanente: sin tiempo de espera. */
export const RUTA_SSE = '/api/notificaciones/stream';

export const buscarRuta = (path: string) =>
  RUTAS.find(({ prefijo }) => path === prefijo || path.startsWith(`${prefijo}/`));
