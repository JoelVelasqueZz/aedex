// Laboratorio geográfico (base vectortrack_geolab). Todos sus datos son SIMULADOS.
import { Punto } from '../dominio';

export const SOURCE = 'SIMULADO';
export const AVISO =
  'Datos simulados con fines académicos: barrios aproximados dibujados a mano y puntos generados, no reales.';

/** Radio de la Tierra que usa MongoDB para $centerSphere (metros). */
export const RADIO_TIERRA_M = 6_378_100;

export const CAPAS = ['barrios', 'viviendas', 'ovitrampas', 'focos'] as const;
export type Capa = (typeof CAPAS)[number];

export type Posicion = [number, number]; // [lng, lat]
export type Anillo = Posicion[];

export interface Poligono {
  type: 'Polygon';
  coordinates: Anillo[];
}

export interface Barrio {
  _id: string;
  nombre: string;
  geometria: Poligono;
  area_km2: number;
  source: string;
}

export interface Vivienda {
  _id: string;
  barrio_id?: string; // lo asigna la siembra con $geoIntersects
  ubicacion: Punto;
  source: string;
}

export type Ovitrampa = Vivienda;

export interface Foco extends Vivienda {
  ovitrampa_id: string;
  fecha: Date;
  huevos: number;
}

export interface Datos {
  barrios: Barrio[];
  viviendas: Vivienda[];
  ovitrampas: Ovitrampa[];
  focos: Foco[];
}
