/** Cantones del selector del mapa. Para añadir datos de otro, cambiar `conDatos` aquí. */
export interface Canton {
  id: string;
  nombre: string;
  /** [latitud, longitud] de la cabecera cantonal (aproximada). */
  centro: [number, number];
  zoom: number;
  conDatos: boolean;
}

const sinDatos = (id: string, nombre: string, lat: number, lng: number): Canton => ({
  id, nombre, centro: [lat, lng], zoom: 14, conDatos: false,
});

export const CANTONES: Canton[] = [
  { id: 'machala', nombre: 'Machala', centro: [-3.2581, -79.9605], zoom: 14, conDatos: true },
  sinDatos('huaquillas', 'Huaquillas', -3.4761, -80.2308),
  sinDatos('santa-rosa', 'Santa Rosa', -3.4489, -79.9595),
  sinDatos('arenillas', 'Arenillas', -3.5556, -80.0658),
  sinDatos('pasaje', 'Pasaje', -3.3264, -79.8069),
  sinDatos('el-guabo', 'El Guabo', -3.2367, -79.83),
  sinDatos('pinas', 'Piñas', -3.6808, -79.6811),
];

/** El mapa no sale de la provincia de El Oro: no se piden teselas de otras partes. */
export const LIMITES_EL_ORO: [[number, number], [number, number]] = [[-3.95, -80.5], [-3.0, -79.35]];
