import { marcadorHtml } from './marcadores';

describe('marcadorHtml', () => {
  it('cada estado tiene su forma y su signo, además del color', () => {
    const [p, v, r] = (['PENDIENTE', 'VISITADA', 'RECHAZADA'] as const).map((e) => marcadorHtml(e, 'OV-1'));
    expect(p).toContain('vt-marca--pendiente');
    expect(v).toContain('✓');
    expect(r).toContain('!');
    expect(new Set([p, v, r]).size).toBe(3);
  });

  it('lleva el nombre como texto, sin interpretar HTML', () => {
    const html = marcadorHtml('PENDIENTE', '<img src=x onerror=alert(1)>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&#60;img');
  });
});
