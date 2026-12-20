/** Forma de los datos del pronóstico. Sin servicios: sirve igual para una vista pública. */
export type Nivel = 'BAJO' | 'MEDIO' | 'ALTO' | 'MUY_ALTO' | 'SIN_DATOS';
export type Tendencia = 'SUBE' | 'BAJA' | 'ESTABLE';

export interface Semana {
  anio: number;
  semana: number;
  fechaInicio: string;
}

export interface Observado extends Semana {
  casos: number;
  preliminar: boolean;
}

export interface Previsto extends Semana {
  horizonte: number;
  casos: number;
  inferior: number;
  superior: number;
  nivelRiesgo: Nivel;
  canal: string;
  tasaPor100000: number;
}

export interface Errores {
  n: number;
  modelo: { mae: number; rmse: number };
  base_persistencia: { mae: number; rmse: number };
}

export interface LluviaSemana {
  fechaInicio: string;
  lluviaMm: number;
}

export interface Oni {
  anio: number;
  mes: number;
  oni: number;
}

export interface DatosLinea {
  observado: Observado[];
  estimaciones: Previsto[];
  pronostico: Previsto[];
  ultimaSemanaConfirmada?: Semana;
  lluvia: LluviaSemana[];
  oni: Oni[];
}

export const NOMBRE_NIVEL: Record<Nivel, string> = { BAJO: 'Bajo', MEDIO: 'Medio', ALTO: 'Alto', MUY_ALTO: 'Muy alto', SIN_DATOS: 'Sin datos' };
export const NOMBRE_TENDENCIA: Record<Tendencia, string> = { SUBE: 'Sube', BAJA: 'Baja', ESTABLE: 'Estable' };

/** Umbrales habituales de NOAA sobre el índice ONI. */
export const estadoEnso = (oni: number) => (oni >= 0.5 ? 'El Niño' : oni <= -0.5 ? 'La Niña' : 'Neutral');
