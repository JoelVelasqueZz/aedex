import { Parroquia } from '../core/parroquias';

const parroquia = (codigo: string, nombre: string, canton: string, urbanas: Parroquia['urbanas'] = []): Parroquia => ({
  codigo, nombre, etiqueta: nombre, canton, cabecera: codigo.endsWith('50'), area_km2: 10, urbanas,
});

/** Dos cantones, uno con la cabecera dividida en urbanas. */
export const LISTA_PARROQUIAS: Parroquia[] = [
  parroquia('070150', 'Machala', 'Machala', [
    { codigo: 'U-0701-PB', nombre: 'Puerto Bolívar', etiqueta: 'Puerto Bolívar' },
    { codigo: 'U-0701-JU', nombre: 'Jubones', etiqueta: 'Jubones' },
  ]),
  parroquia('070154', 'El Retiro', 'Machala'),
  parroquia('070950', 'Pasaje', 'Pasaje'),
];
