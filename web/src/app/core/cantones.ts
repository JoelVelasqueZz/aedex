/** Cantones del selector del mapa. Para añadir datos de otro, cambiar `conDatos` aquí. */
export interface Canton {
  id: string;
  nombre: string;
  /** [latitud, longitud] de la cabecera cantonal (aproximada). */
  centro: [number, number];
  zoom: number;
  conDatos: boolean;
}

const canton = (id: string, nombre: string, lat: number, lng: number, conDatos = true): Canton => ({
  id, nombre, centro: [lat, lng], zoom: 14, conDatos,
});

/** Toda la provincia: es lo que se ve al abrir. */
export const PROVINCIA = 'el-oro';

export const CANTONES: Canton[] = [
  { id: PROVINCIA, nombre: 'El Oro (provincia)', centro: [-3.45, -79.9], zoom: 10, conDatos: true },
  canton('machala', 'Machala', -3.2581, -79.9605),
  canton('huaquillas', 'Huaquillas', -3.4761, -80.2308),
  canton('santa-rosa', 'Santa Rosa', -3.4489, -79.9595),
  canton('arenillas', 'Arenillas', -3.5556, -80.0658),
  canton('pasaje', 'Pasaje', -3.3264, -79.8069),
  canton('el-guabo', 'El Guabo', -3.2367, -79.83),
  canton('pinas', 'Piñas', -3.6808, -79.6811),
  canton('zaruma', 'Zaruma', -3.6927, -79.6105),
  canton('portovelo', 'Portovelo', -3.7154, -79.6177),
  canton('balsas', 'Balsas', -3.7612, -79.8232),
  canton('marcabeli', 'Marcabelí', -3.7855, -79.9117),
  canton('atahualpa', 'Atahualpa', -3.592, -79.661, false),
  canton('chilla', 'Chilla', -3.458, -79.591, false),
  canton('las-lajas', 'Las Lajas', -3.8, -80.07, false),
];

/**
 * ¿Algo de `nombre` (cantón de una zona o de la geobase) entra en el cantón elegido? La geobase
 * sembrada por defecto no dice el cantón: es toda de Machala.
 */
export const delCanton = (elegido: Canton, nombre: string | null | undefined): boolean =>
  elegido.id === PROVINCIA || (nombre ?? 'Machala') === elegido.nombre;

/** El mapa no sale de la provincia de El Oro: no se piden teselas de otras partes. */
export const LIMITES_EL_ORO: [[number, number], [number, number]] = [[-3.95, -80.5], [-3.0, -79.35]];
