import { lecturaQr } from './canales';
import { MENSAJE_FORMATO_ANTERIOR, esFormatoAnterior, parsearUrlEtiqueta } from './url';

const ID = '6b918814-00b9-4682-9f3b-d65f42f6140b';
const FIRMA = '_qopntruv7gpvs5BlDm6VuJW1cpwNXqlzgI8kITmZaQ';

describe('parsearUrlEtiqueta', () => {
  it('extrae el objeto y la firma de la URL grabada', () => {
    expect(parsearUrlEtiqueta(`https://aedex.app/${ID}?s=${FIRMA}`)).toEqual({ objetoId: ID, firma: FIRMA });
    // Cualquier dominio: quien decide si la firma vale es el servidor
    expect(parsearUrlEtiqueta(`  http://otro.ec/a/b/${ID.toUpperCase()}?s=${FIRMA}\n`)).toEqual({ objetoId: ID, firma: FIRMA });
  });

  it.each([
    ['sin firma', `https://aedex.app/${ID}`],
    ['con un UUID malo', `https://aedex.app/123?s=${FIRMA}`],
    ['con una firma imposible', `https://aedex.app/${ID}?s=a%20b`],
    ['del formato anterior', `https://vt.ec/t/${ID}?s=${FIRMA}`],
    ['que no es una URL', 'hola'],
    ['vacía', ''],
  ])('rechaza una URL %s', (_n, texto) => expect(parsearUrlEtiqueta(texto)).toBeNull());
});

describe('QR de la etiqueta', () => {
  it('acepta la URL de producción, sin segmento intermedio', () => {
    expect(lecturaQr(`https://aedex.app/${ID}?s=${FIRMA}`)).toEqual({ objetoId: ID, firma: FIRMA, canal: 'QR' });
  });

  it('rechaza el formato anterior diciendo que hay que imprimir el QR nuevo', () => {
    const viejo = `https://vt.ec/t/${ID}?s=${FIRMA}`;
    expect(esFormatoAnterior(viejo)).toBe(true);
    expect(() => lecturaQr(viejo)).toThrow(MENSAJE_FORMATO_ANTERIOR);
  });

  it('no confunde otra dirección con el formato anterior', () => {
    expect(() => lecturaQr('https://ejemplo.ec/t/menu')).toThrow('no es una etiqueta de AEDEX');
  });
});
