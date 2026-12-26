/**
 * Altura de cada zona e intervenciones simuladas. Las reglas que las convierten en huevos son un
 * supuesto para la demostración, no un modelo calibrado.
 */

/** Metros sobre el mar, promedio de las ovitrampas de la zona en el relieve del panel (Copernicus DEM). */
export const ALTURA_ZONA: Record<string, number> = {
  'sim-machala-centro': 12, 'sim-machala-la-providencia': 7, 'sim-machala-las-brisas': 10, 'sim-machala-el-bosque': 9,
  'sim-machala-puerto-bolivar': 4, 'sim-huaquillas-este': 11, 'sim-huaquillas-oeste': 10, 'sim-santa-rosa-norte': 9,
  'sim-santa-rosa-sur': 11, 'sim-pasaje-norte': 29, 'sim-pasaje-sur': 29, 'sim-el-guabo': 17, 'sim-arenillas': 58,
  'sim-pinas': 1016, 'sim-portovelo': 651, 'sim-zaruma': 1192, 'sim-balsas': 675, 'sim-marcabeli': 514,
  'sim-machala-el-cambio': 13, 'sim-machala-9-de-mayo': 8, 'sim-machala-jubones': 8, 'sim-machala-el-retiro': 3,
  'sim-huaquillas-hualtaco': 5, 'sim-huaquillas-union-lojana': 12, 'sim-huaquillas-milton-reyes': 8,
  'sim-santa-rosa-bellamaria': 175, 'sim-el-guabo-barbones': 7, 'sim-arenillas-palmales': 69, 'sim-pinas-moromoro': 862,
  'sim-portovelo-curtincapa': 1067, 'sim-zaruma-huertas': 1284, 'sim-balsas-bellamaria': 605,
  'sim-atahualpa-paccha': 1569, 'sim-atahualpa-ayapamba': 2325, 'sim-chilla': 2461,
  'sim-las-lajas-la-victoria': 400, 'sim-las-lajas-la-libertad': 345,
};

/** Baja de forma continua: 1,2 al nivel del mar, la mitad cerca de los 800 m y casi nada a los 2400 m. */
export const factorAltura = (metros: number): number => 1.2 * Math.exp(-((Math.max(0, metros) / 1100) ** 1.3));

export const TIPOS_INTERVENCION = ['ELIMINACION_CRIADEROS', 'LARVICIDA', 'VISITA_CASA_A_CASA'] as const;
export type TipoIntervencion = (typeof TIPOS_INTERVENCION)[number];

/** Zona y semana (0 es la más antigua de las 17). Se hacen el sábado: el efecto empieza la semana siguiente. */
export const PLAN_INTERVENCIONES: { zona: string; semana: number; tipo: TipoIntervencion }[] = [
  { zona: 'sim-pasaje-sur', semana: 8, tipo: 'ELIMINACION_CRIADEROS' },
  { zona: 'sim-machala-centro', semana: 9, tipo: 'ELIMINACION_CRIADEROS' },
  { zona: 'sim-santa-rosa-norte', semana: 10, tipo: 'VISITA_CASA_A_CASA' },
  { zona: 'sim-huaquillas-oeste', semana: 11, tipo: 'LARVICIDA' },
  { zona: 'sim-machala-puerto-bolivar', semana: 11, tipo: 'LARVICIDA' },
  { zona: 'sim-machala-las-brisas', semana: 12, tipo: 'ELIMINACION_CRIADEROS' },
  { zona: 'sim-las-lajas-la-victoria', semana: 12, tipo: 'VISITA_CASA_A_CASA' },
  { zona: 'sim-el-guabo', semana: 13, tipo: 'ELIMINACION_CRIADEROS' },
];

/** Baja unas cuatro semanas y luego rebota en parte: no vuelve a lo de antes. */
const EFECTO = [1, 0.45, 0.25, 0.3, 0.5, 0.7, 0.8];
export const efectoIntervencion = (semanasDespues: number): number =>
  semanasDespues <= 0 ? 1 : (EFECTO[semanasDespues] ?? 0.85);
