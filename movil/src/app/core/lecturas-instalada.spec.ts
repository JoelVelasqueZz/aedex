import { UltimaLectura, sinLectura, textoAtraso } from './lecturas';

describe('sin lectura, contando desde la instalación', () => {
  const ahora = new Date('2026-12-22T12:00:00Z');
  const l = (id: string, ultima: string | null, instalada_en?: string): UltimaLectura => ({ objeto_id: id, nombre: id, zona_id: 'a', ultima_lectura: ultima, ...(instalada_en && { instalada_en }) });

  it('una recién instalada no sale; una instalada hace 9 días sin leer, sí', () => {
    const r = sinLectura([l('hoy', null, '2026-12-22T08:00:00Z'), l('vieja', null, '2026-12-13T08:00:00Z')], 7, ahora);
    expect(r.map((x) => [x.objeto_id, x.dias])).toEqual([['vieja', 9]]);
    expect(textoAtraso(r[0])).toBe('Instalada hace 9 días, nunca leída');
  });

  it('si ya se leyó manda la lectura, y sin fecha de instalación sigue siendo «Nunca leída»', () => {
    const r = sinLectura([l('leida', '2026-12-10T08:00:00Z', '2026-11-01T08:00:00Z'), l('nunca', null)], 7, ahora);
    expect(r.map(textoAtraso)).toEqual(['Nunca leída', 'Hace 12 días']);
  });
});
