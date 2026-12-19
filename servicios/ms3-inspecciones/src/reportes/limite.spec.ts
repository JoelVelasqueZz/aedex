import { claves } from './limite';

describe('claves del límite de reportes', () => {
  const dia = (instante: string) => claves('7', '1.2.3.4', Date.parse(instante));

  it('el día cambia a medianoche de Ecuador (America/Guayaquil, UTC-5), no de UTC', () => {
    expect(dia('2026-12-18T23:59:59-05:00')).toEqual(['reportes:u:7:2026-12-18', 'reportes:ip:1.2.3.4:2026-12-18']);
    expect(dia('2026-12-19T00:00:00-05:00')).toEqual(['reportes:u:7:2026-12-19', 'reportes:ip:1.2.3.4:2026-12-19']);
    // La medianoche UTC son las 19:00 en Ecuador: sigue siendo el mismo día
    expect(dia('2026-12-19T00:00:00Z')[0]).toBe('reportes:u:7:2026-12-18');
  });

  it('coincide con lo que dice la base de zonas horarias', () => {
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Guayaquil' });
    for (const instante of ['2026-01-01T04:59:00Z', '2026-07-01T05:01:00Z', '2026-12-18T12:00:00Z']) {
      expect(dia(instante)[0].endsWith(local.format(new Date(instante)))).toBe(true);
    }
  });
});
