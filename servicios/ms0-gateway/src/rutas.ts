import { Config } from './config';

export interface Ruta {
  prefijo: string;
  servicio: keyof Config['servicios'];
  /** Si se indica, solo estos roles pasan (GET y HEAD); sin ella, basta un token válido. */
  roles?: readonly string[];
  /** Roles para los demás métodos. */
  escritura?: readonly string[];
  /** Solo la ruta exacta, sin subrutas. */
  exacta?: boolean;
}

const ANALISIS = ['SUPERVISOR', 'ADMIN'] as const;
const CAMPO = ['TECNICO', ...ANALISIS] as const;

/** Los prefijos son los que ya exponen los servicios: la ruta no se reescribe. */
export const RUTAS: Ruta[] = [
  { prefijo: '/api/auth', servicio: 'auth' },
  { prefijo: '/api/zonas', servicio: 'tag' },
  { prefijo: '/api/objetos', servicio: 'tag' },
  { prefijo: '/api/etiquetas', servicio: 'tag' },
  // Los conteos agregados van antes que sus prefijos generales, que no filtran por rol
  { prefijo: '/api/inspecciones/participacion', servicio: 'inspection', roles: ANALISIS, escritura: ['ADMIN'] },
  { prefijo: '/api/inspecciones/reportes', servicio: 'inspection', roles: ['CIUDADANO'] },
  // Revisión de reportes: otro prefijo para no ampliar los roles de /reportes (solo CIUDADANO)
  { prefijo: '/api/inspecciones/revision', servicio: 'inspection', roles: ANALISIS, escritura: ANALISIS },
  { prefijo: '/api/inspecciones', servicio: 'inspection' },
  { prefijo: '/api/trampas/cobertura', servicio: 'inspection', roles: CAMPO, escritura: ['ADMIN'] },
  { prefijo: '/api/trampas', servicio: 'inspection' },
  { prefijo: '/api/geolab', servicio: 'inspection' },
  { prefijo: '/api/notificaciones', servicio: 'notification' },
  // La tarjeta es lo único de datos que ve un ciudadano; va antes que el prefijo general
  { prefijo: '/api/datos/situacion/ciudadano', servicio: 'datos', exacta: true },
  { prefijo: '/api/datos', servicio: 'datos', roles: ANALISIS, escritura: ['ADMIN'] },
  { prefijo: '/api/ml', servicio: 'ml', roles: ANALISIS, escritura: ['ADMIN'] },
  { prefijo: '/api/epi', servicio: 'epi', roles: ANALISIS, escritura: ['ADMIN'] },
];

/** Conexión permanente: sin tiempo de espera. */
export const RUTA_SSE = '/api/notificaciones/stream';

export const buscarRuta = (path: string) =>
  RUTAS.find(({ prefijo, exacta }) => path === prefijo || (!exacta && path.startsWith(`${prefijo}/`)));
