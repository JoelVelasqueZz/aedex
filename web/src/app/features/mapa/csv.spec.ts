import { csvViviendas } from './csv';

const v = (id: string, extra: object = {}) => ({
  id, barrio_id: 'barrio-01', distancia_m: 12.3,
  ubicacion: { type: 'Point' as const, coordinates: [-79.95, -3.26] as [number, number] },
  ...extra,
});

describe('CSV del radio de intervención', () => {
  const csv = csvViviendas([v('viv-001'), v('viv-002')], new Map([['barrio-01', 'Centro']]), 'foco-01', 200);
  const lineas = csv.replace(/^﻿/, '').split('\r\n');

  it('empieza con BOM y la leyenda DATOS SIMULADOS', () => {
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(lineas[0]).toBe('DATOS SIMULADOS');
    expect(lineas[1]).toContain('foco-01');
    expect(lineas[1]).toContain('200 m');
  });

  it('una fila por vivienda, con punto y coma', () => {
    expect(lineas[2]).toBe('vivienda;barrio;latitud;longitud;distancia_m');
    expect(lineas[3]).toBe('viv-001;Centro;-3.26;-79.95;12.3');
    expect(lineas.filter(Boolean)).toHaveLength(5);
  });

  it('entrecomilla y desactiva fórmulas', () => {
    const malo = csvViviendas([v('=HYPERLINK("x")', { barrio_id: 'a;b' })], new Map(), 'foco-01', 200);
    expect(malo).toContain(`"'=HYPERLINK(""x"")";"a;b"`);
  });
});
