import { BASE_URL_POR_DEFECTO } from '../config';
import { FirmaService, LARGO_MAXIMO_URL } from './firma.service';

const SECRETO = 'clave-hmac-de-prueba-de-al-menos-32-bytes';
const ID = '3f2b8c1e-9a4d-4e7b-8c2a-1d5e6f7a8b9c';

describe('FirmaService', () => {
  const firma = new FirmaService({ hmacSecret: SECRETO, baseUrl: BASE_URL_POR_DEFECTO });

  it('acepta su propia firma y rechaza una alterada o de otro objeto', () => {
    const f = firma.firmar(ID);
    expect(f).toHaveLength(43);
    expect(firma.verificar(ID, f)).toBe(true);
    expect(firma.verificar(ID, f.slice(0, -1) + (f.endsWith('A') ? 'B' : 'A'))).toBe(false);
    expect(firma.verificar('00000000-0000-0000-0000-000000000000', f)).toBe(false);
    expect(firma.verificar(ID, '')).toBe(false);
  });

  it(`la URL a grabar con la base por defecto no supera ${LARGO_MAXIMO_URL} caracteres`, () => {
    const url = firma.url(ID);
    expect(url).toBe(`${BASE_URL_POR_DEFECTO}/${ID}?s=${firma.firmar(ID)}`);
    expect(url.length).toBeLessThanOrEqual(LARGO_MAXIMO_URL);
  });

  it('no arranca si TAG_BASE_URL hace que la URL pase del máximo', () => {
    expect(
      () => new FirmaService({ hmacSecret: SECRETO, baseUrl: 'https://vectortrack-el-oro.example.org/etiquetas' }),
    ).toThrow(/demasiado larga/);
  });
});
