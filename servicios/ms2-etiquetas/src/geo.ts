import { ValidateBy, ValidationOptions } from 'class-validator';

export interface Punto {
  type: 'Point';
  coordinates: [number, number];
}

export interface Poligono {
  type: 'Polygon';
  coordinates: [number, number][][];
}

const esObjeto = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** [longitud, latitud] en grados. */
const esPosicion = (p: unknown): p is [number, number] =>
  Array.isArray(p) &&
  p.length === 2 &&
  p.every((n) => typeof n === 'number' && Number.isFinite(n)) &&
  Math.abs(p[0]) <= 180 &&
  Math.abs(p[1]) <= 90;

export const esPunto = (v: unknown): v is Punto =>
  esObjeto(v) && v.type === 'Point' && esPosicion(v.coordinates);

export const esPoligono = (v: unknown): v is Poligono =>
  esObjeto(v) &&
  v.type === 'Polygon' &&
  Array.isArray(v.coordinates) &&
  v.coordinates.length >= 1 &&
  v.coordinates.every(
    (anillo) =>
      Array.isArray(anillo) &&
      anillo.length >= 4 &&
      anillo.length <= 10000 &&
      anillo.every(esPosicion) &&
      anillo[0][0] === anillo[anillo.length - 1][0] &&
      anillo[0][1] === anillo[anillo.length - 1][1],
  );

/** GeoJSON limpio (solo type y coordinates) para ST_GeomFromGeoJSON. */
export const aTexto = (g: Punto | Poligono): string =>
  JSON.stringify({ type: g.type, coordinates: g.coordinates });

export const EsPunto = (opciones?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'esPunto',
      validator: {
        validate: esPunto,
        defaultMessage: () => '$property debe ser un GeoJSON Point con coordenadas [longitud, latitud]',
      },
    },
    opciones,
  );

export const EsPoligono = (opciones?: ValidationOptions) =>
  ValidateBy(
    {
      name: 'esPoligono',
      validator: {
        validate: esPoligono,
        defaultMessage: () => '$property debe ser un GeoJSON Polygon con anillos cerrados [longitud, latitud]',
      },
    },
    opciones,
  );
