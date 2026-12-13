import { parsearUrlEtiqueta } from './url';

const ID = '6b918814-00b9-4682-9f3b-d65f42f6140b';
const FIRMA = '_qopntruv7gpvs5BlDm6VuJW1cpwNXqlzgI8kITmZaQ';

describe('parsearUrlEtiqueta', () => {
  it('extrae el objeto y la firma de la URL grabada', () => {
    expect(parsearUrlEtiqueta(`https://vt.ec/t/${ID}?s=${FIRMA}`)).toEqual({ objetoId: ID, firma: FIRMA });
    // Cualquier dominio: quien decide si la firma vale es el servidor
    expect(parsearUrlEtiqueta(`  http://otro.ec/a/b/${ID.toUpperCase()}?s=${FIRMA}\n`)).toEqual({ objetoId: ID, firma: FIRMA });
  });

  it.each([
    ['sin firma', `https://vt.ec/t/${ID}`],
    ['con un UUID malo', `https://vt.ec/t/123?s=${FIRMA}`],
    ['con una firma imposible', `https://vt.ec/t/${ID}?s=a%20b`],
    ['que no es una URL', 'hola'],
    ['vacía', ''],
  ])('rechaza una URL %s', (_n, texto) => expect(parsearUrlEtiqueta(texto)).toBeNull());
});
