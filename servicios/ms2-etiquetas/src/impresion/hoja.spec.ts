import { randomUUID } from 'node:crypto';
import { contarPaginas, leerPdf } from '../../test/leer-pdf';
import { LARGO_MAXIMO_URL } from '../etiquetas/firma.service';
import { hojaQr } from './hoja';

const FIRMA = 'Ab-_0OIl1'.padEnd(43, 'x');
const etiquetas = (n: number, base = 'https://vt.ec') =>
  Array.from({ length: n }, (_, i) => ({ nombre: `OV-${String(i + 1).padStart(4, '0')}`, url: `${base}/${randomUUID()}?s=${FIRMA}` }));
const MM = 72 / 25.4;

describe('hoja de etiquetas QR', () => {
  it.each([[1, 1], [12, 1], [13, 2], [100, 9]])('%i etiquetas ocupan %i página(s)', async (n, paginas) => {
    expect(contarPaginas(await hojaQr(etiquetas(n), 'Lote'))).toBe(paginas);
  });

  it('cada QR se lee y lleva a su dirección, en orden y sin repetir', async () => {
    const lista = etiquetas(13);
    const leidos = leerPdf(await hojaQr(lista, 'Lote')).flatMap((p) => p.qr);
    expect(leidos).toEqual(lista.map((e) => e.url));
  });

  it('también con la dirección más larga que admite el servicio (100 caracteres)', async () => {
    const [e] = etiquetas(1, 'https://aedex.app');
    expect(e.url).toHaveLength(LARGO_MAXIMO_URL);
    const [{ qr, texto }] = leerPdf(await hojaQr([e], ''));
    expect(qr).toEqual([e.url]);
    expect(texto.replace(/\n/g, '')).toContain(e.url);
  });

  it('el QR mide 40 mm', async () => {
    const [{ rects }] = leerPdf(await hojaQr(etiquetas(1), 'Lote'));
    const ancho = Math.max(...rects.map(([x, , w]) => x + w)) - Math.min(...rects.map(([x]) => x));
    const alto = Math.max(...rects.map(([, y, , h]) => y + h)) - Math.min(...rects.map(([, y]) => y));
    expect(ancho / MM).toBeCloseTo(40, 1);
    expect(alto / MM).toBeCloseTo(40, 1);
  });

  it('lleva impresos el código, la dirección completa y el pie', async () => {
    const [e] = etiquetas(1);
    const [{ texto }] = leerPdf(await hojaQr([e], 'Machala, enero'));
    expect(texto).toContain('AEDEX');
    expect(texto).toContain(e.nombre);
    expect(texto.replace(/\n/g, '')).toContain(e.url);
    expect(texto).toContain('Machala, enero');
  });

  it('un nombre muy largo no estropea la hoja', async () => {
    const lista = etiquetas(12).map((e) => ({ ...e, nombre: 'Ñandú '.repeat(20) }));
    const pdf = await hojaQr(lista, 'x'.repeat(300));
    expect(contarPaginas(pdf)).toBe(1);
    expect(leerPdf(pdf)[0].qr).toHaveLength(12);
  });
});
