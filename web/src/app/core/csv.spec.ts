import { celda, csvTabla } from './csv';

const sinBom = (csv: string) => csv.replace(/^﻿/, '').split('\r\n');

describe('CSV', () => {
  it.each(['=', '+', '-', '@', '\t'])('neutraliza el texto que empieza por %j', (inicio) => {
    expect(celda(`${inicio}SUMA(A1)`)).toBe(`'${inicio}SUMA(A1)`);
  });

  it('neutraliza y además entrecomilla', () => {
    expect(celda('=1;2')).toBe(`"'=1;2"`);
    expect(celda('\r=1')).toBe(`"'\r=1"`);
  });

  it('los números negativos no se tocan', () => {
    expect(celda(-79.95)).toBe('-79.95');
  });

  it('entrecomilla separadores, comillas y saltos', () => {
    expect(celda('a;b')).toBe('"a;b"');
    expect(celda('di "x"')).toBe('"di ""x"""');
    expect(celda('a\nb')).toBe('"a\nb"');
  });

  it('una tabla lleva BOM, la leyenda de simulados y sus filas', () => {
    const csv = csvTabla(['a', 'b'], [[1, '@x']], true);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(sinBom(csv)).toEqual(['DATOS SIMULADOS', 'a;b', `1;'@x`, '']);
    expect(sinBom(csvTabla(['a'], [], false))).toEqual(['a', '']);
  });
});
