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
  /** Se lee (GET y HEAD) sin token. Solo para agregados que puede ver cualquiera. */
  publica?: true;
}

const ANALISIS = ['SUPERVISOR', 'ADMIN'] as const;
const CAMPO = ['TECNICO', ...ANALISIS] as const;
const TODOS = ['CIUDADANO', ...CAMPO] as const;

/** Los prefijos son los que ya exponen los servicios: la ruta no se reescribe. */
export const RUTAS: Ruta[] = [
  // Supervisión solo recibe id y nombre; la lista con correos y los cambios son de ADMIN
  { prefijo: '/api/auth/users/nombres', servicio: 'auth', exacta: true, roles: ANALISIS, escritura: [] },
  { prefijo: '/api/auth/users', servicio: 'auth', roles: ['ADMIN'] },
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
  // Cuándo se leyó cada ovitrampa: solo personal de campo y supervisión
  { prefijo: '/api/trampas/ultimas-lecturas', servicio: 'inspection', exacta: true, roles: CAMPO, escritura: [] },
  { prefijo: '/api/trampas', servicio: 'inspection' },
  { prefijo: '/api/geolab', servicio: 'inspection' },
  // Personal: la ciudadanía sigue por cantón
  { prefijo: '/api/parroquias', servicio: 'inspection', roles: CAMPO, escritura: [] },
  // Qué parroquias tiene cada técnico: él lee las suyas (`/mias`; el servicio lo comprueba), supervisión asigna
  { prefijo: '/api/asignaciones', servicio: 'inspection', roles: CAMPO, escritura: ANALISIS },
  { prefijo: '/api/notificaciones', servicio: 'notification' },
  // La tarjeta es lo único de datos que ve un ciudadano; va antes que el prefijo general
  { prefijo: '/api/datos/situacion/ciudadano', servicio: 'datos', exacta: true },
  { prefijo: '/api/datos', servicio: 'datos', roles: ANALISIS, escritura: ['ADMIN'] },
  // Lo único de pronóstico y ovitrampas que ve cualquier persona con sesión: agregados, rutas exactas
  // Solo lectura: escritura vacía rechaza cualquier otro método
  { prefijo: '/api/ml/semaforo', servicio: 'ml', exacta: true, roles: TODOS, escritura: [] },
  { prefijo: '/api/ml', servicio: 'ml', roles: ANALISIS, escritura: ['ADMIN'] },
  { prefijo: '/api/epi/canton/semana', servicio: 'epi', exacta: true, roles: TODOS, escritura: [] },
  { prefijo: '/api/epi', servicio: 'epi', roles: ANALISIS, escritura: ['ADMIN'] },
  // La portada sin sesión: lo único que se reenvía sin token
  { prefijo: '/api/publico/mapa', servicio: 'inspection', exacta: true, publica: true, escritura: [] },
  { prefijo: '/api/publico/contornos', servicio: 'inspection', exacta: true, publica: true, escritura: [] },
  { prefijo: '/api/publico/tendencia', servicio: 'datos', exacta: true, publica: true, escritura: [] },
  { prefijo: '/api/publico/semaforo', servicio: 'ml', exacta: true, publica: true, escritura: [] },
];

/** Conexión permanente: sin tiempo de espera. */
export const RUTA_SSE = '/api/notificaciones/stream';

export const buscarRuta = (path: string) =>
  RUTAS.find(({ prefijo, exacta }) => path === prefijo || (!exacta && path.startsWith(`${prefijo}/`)));
