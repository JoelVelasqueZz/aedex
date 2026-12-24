/** Formas de las respuestas de /api/geolab (datos SIMULADOS). */
export type Capa = 'barrios' | 'viviendas' | 'ovitrampas' | 'focos';

/** Las que se pueden mostrar u ocultar. Los barrios sirven para filtrar y buscar, pero no se dibujan. */
export const CAPAS: { id: Capa; nombre: string }[] = [
  { id: 'focos', nombre: 'Focos' },
  { id: 'ovitrampas', nombre: 'Ovitrampas' },
  { id: 'viviendas', nombre: 'Viviendas' },
];

/** Qué se sabe de una ovitrampa en el lapso que se mira. */
export type EstadoLectura = 'con-huevos' | 'sin-huevos' | 'sin-lectura' | 'desconocida';

export interface Elemento {
  type: 'Feature';
  id: string;
  geometry: { type: 'Point' | 'Polygon'; coordinates: any };
  properties: {
    capa: Capa;
    source: string;
    nombre?: string;
    /** Solo en los datos de demostración; sin él, Machala. */
    canton?: string;
    area_km2?: number;
    barrio_id?: string;
    ovitrampa_id?: string;
    fecha?: string;
    /** En focos, los contados; en ovitrampas, la suma de sus focos del periodo. */
    huevos?: number;
    /** Solo en ovitrampas: cuántos focos del periodo tiene. */
    focos?: number;
    /** Solo en ovitrampas de demostración: lecturas sembradas, con o sin huevos. */
    lecturas?: number;
    /** Lo calcula el panel para el lapso elegido (periodo.ts). */
    lectura?: EstadoLectura;
    /** La lectura más alta del lapso. */
    mayor?: number;
  };
}

export interface Geobase {
  type: 'FeatureCollection';
  simulado: boolean;
  aviso: string;
  features: Elemento[];
}

export interface Densidad {
  barrio_id: string;
  canton?: string;
  nombre: string;
  area_km2: number;
  focos: number;
  huevos: number;
  viviendas: number;
  ovitrampas: number;
  ovitrampas_con_focos: number;
  focos_por_km2: number;
  huevos_por_km2: number;
}

export interface Cercano {
  id: string;
  barrio_id: string;
  distancia_m: number;
  ubicacion: { type: 'Point'; coordinates: [number, number] };
}

export interface RadioDeFoco {
  foco: { id: string; huevos: number };
  radio_m: number;
  total: number;
  viviendas: Cercano[];
}

export interface Intervencion {
  viviendas_unicas: number;
  en_mas_de_un_radio: number;
}
