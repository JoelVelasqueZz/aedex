import { generar, ZONAS_FOCO, ZONA_SIN_LECTURA_ACTUAL } from '../src/demo/generador';
import { enJornada } from '../src/demo/calendario';
import { geobaseDemo } from '../src/demo/geobase';
import { Nivel, serieDe, semanasDemo } from '../src/demo/pronostico';
import { dentro } from '../src/geolab/geometria';
import { manifiestoDePrueba } from './manifiesto-demo';

const manifiesto = manifiestoDePrueba();
/** Sábado 19/12/2026 a las 18:00 de Ecuador: semana 50. */
const AHORA = new Date('2026-12-19T23:00:00Z');
const serie = (nivel: Nivel, ahora = AHORA) => semanasDemo(ahora).map((semana) => ({ semana, nivel, casos: 60 }));
const demo = (nivel: Nivel = 'ALTO', ahora = AHORA, semilla = 42) =>
  generar({ manifiesto, pronostico: serie(nivel, ahora), ahora, tecnicoDemo: 4, semilla });

const cantonDe = new Map(manifiesto.zonas.map((z) => [z.id, z.canton]));
const ipo = (lecturas: ReturnType<typeof demo>['lecturas'], cantones: string[]) => {
  const l = lecturas.filter((x) => cantones.includes(cantonDe.get(x.trampa.zona_id)!));
  return l.filter((x) => x.huevos > 0).length / l.length;
};
const ALTA = ['Piñas', 'Portovelo', 'Zaruma'];
const COSTA = ['Machala', 'Huaquillas', 'Santa Rosa', 'Pasaje', 'El Guabo', 'Arenillas'];

/** La regla de notification-service: 3 ovitrampas distintas con huevos en 7 días. */
function reincidentes(lecturas: ReturnType<typeof demo>['lecturas']): string[] {
  const positivas = lecturas.filter((l) => l.huevos > 0);
  return [...new Set(positivas
    .filter((fin) => new Set(positivas
      .filter((p) => p.trampa.zona_id === fin.trampa.zona_id && p.timestamp <= fin.timestamp
        && p.timestamp.getTime() > fin.timestamp.getTime() - 7 * 86_400_000)
      .map((p) => p.trampa.objeto_id)).size >= 3)
    .map((l) => l.trampa.zona_id))];
}

describe('semanas y pronóstico', () => {
  it('las 17 semanas terminan en la actual, también al cambiar de año', () => {
    expect(semanasDemo(AHORA).map((s) => s.id)).toEqual([
      '2026-34', '2026-35', '2026-36', '2026-37', '2026-38', '2026-39', '2026-40', '2026-41', '2026-42',
      '2026-43', '2026-44', '2026-45', '2026-46', '2026-47', '2026-48', '2026-49', '2026-50',
    ]);
    expect(semanasDemo(new Date('2027-01-06T12:00:00Z')).map((s) => s.id)).toEqual([
      '2026-37', '2026-38', '2026-39', '2026-40', '2026-41', '2026-42', '2026-43', '2026-44', '2026-45',
      '2026-46', '2026-47', '2026-48', '2026-49', '2026-50', '2026-51', '2026-52', '2027-01',
    ]);
  });

  it('toma cada semana del pronóstico y, si falta, la más cercana avisando', () => {
    const punto = (semana: number, nivelRiesgo: Nivel, casos: number) => ({ anio: 2026, semana, nivelRiesgo, casos });
    const respuesta = {
      estimaciones: [punto(47, 'MEDIO', 51), punto(48, 'MEDIO', 54)],
      pronostico: [punto(49, 'MEDIO', 50), punto(50, 'ALTO', 64)],
    };
    const { serie: s, avisos } = serieDe(respuesta, semanasDemo(AHORA));
    expect(s.map((x) => [x.semana.id, x.nivel, x.casos])).toEqual([
      ['2026-34', 'MEDIO', 51], ['2026-35', 'MEDIO', 51], ['2026-36', 'MEDIO', 51], ['2026-37', 'MEDIO', 51],
      ['2026-38', 'MEDIO', 51],
      ['2026-39', 'MEDIO', 51], ['2026-40', 'MEDIO', 51], ['2026-41', 'MEDIO', 51], ['2026-42', 'MEDIO', 51],
      ['2026-43', 'MEDIO', 51], ['2026-44', 'MEDIO', 51], ['2026-45', 'MEDIO', 51],
      ['2026-46', 'MEDIO', 51], ['2026-47', 'MEDIO', 51], ['2026-48', 'MEDIO', 54],
      ['2026-49', 'MEDIO', 50], ['2026-50', 'ALTO', 64],
    ]);
    expect(avisos).toHaveLength(13);
    expect(avisos[12]).toContain('2026-46');
    expect(() => serieDe({ estimaciones: [], pronostico: [] }, semanasDemo(AHORA))).toThrow('pronóstico');
  });
});

describe('generador de demostración', () => {
  it('reparte lecturas desde que se instalan las ovitrampas (dos semanas), ninguna en el futuro', () => {
    const { lecturas, reportes } = demo();
    const enSemana = semanasDemo(AHORA).map((s) => lecturas.filter((l) => l.timestamp >= s.desde && l.timestamp < s.hasta).length);
    expect(enSemana[0]).toBe(0);
    expect(enSemana[1]).toBeGreaterThan(30);
    for (const s of semanasDemo(AHORA)) {
      const n = enSemana[semanasDemo(AHORA).findIndex((x) => x.id === s.id)];
      if (s.id > '2026-35') expect(n).toBeGreaterThan(50);
      expect(reportes.filter((r) => r.creado_en >= s.desde && r.creado_en < s.hasta).length).toBeGreaterThan(4);
    }
    expect(lecturas.every((l) => l.timestamp < AHORA)).toBe(true);
    expect(reportes.every((r) => r.creado_en < AHORA)).toBe(true);
  });

  it('un domingo de madrugada aún no hay lecturas de la semana actual: nadie trabaja a esa hora', () => {
    const ahora = new Date('2026-12-20T05:30:00Z'); // domingo 00:30 en Ecuador
    const { lecturas } = demo('ALTO', ahora);
    const actual = semanasDemo(ahora)[16];
    expect(actual.id).toBe('2026-51');
    expect(lecturas.filter((l) => l.timestamp >= actual.desde)).toHaveLength(0);
    expect(lecturas.filter((l) => !enJornada(l.timestamp))).toHaveLength(0);
    expect(lecturas.every((l) => l.timestamp < ahora)).toBe(true);
  });

  it('es reproducible con la misma semilla', () => {
    expect(demo()).toEqual(demo());
    expect(demo('ALTO', AHORA, 7).lecturas.map((l) => l.huevos)).not.toEqual(demo().lecturas.map((l) => l.huevos));
  });

  it('Balsas y Marcabelí también tienen lecturas; una zona de la costa queda sin ellas solo esta semana', () => {
    const { lecturas } = demo();
    expect(lecturas.filter((l) => ['Balsas', 'Marcabelí'].includes(cantonDe.get(l.trampa.zona_id)!))).toHaveLength(58);
    const zona = lecturas.filter((l) => l.trampa.zona_id === ZONA_SIN_LECTURA_ACTUAL);
    expect(zona.length).toBeGreaterThan(0);
    expect(zona.every((l) => l.timestamp < semanasDemo(AHORA)[16].desde)).toBe(true);
  });

  it('la cobertura de la semana actual es parcial', () => {
    const actual = semanasDemo(AHORA)[16];
    const visitadas = demo().lecturas.filter((l) => l.timestamp >= actual.desde).length;
    expect(visitadas).toBeGreaterThan(manifiesto.trampas.length * 0.5);
    expect(visitadas).toBeLessThan(manifiesto.trampas.length * 0.9);
  });

  it('el IPO sigue el nivel de riesgo y es mayor en la costa que en la zona alta', () => {
    expect(ipo(demo('ALTO').lecturas, COSTA)).toBeGreaterThan(ipo(demo('MEDIO').lecturas, COSTA));
    expect(ipo(demo('MEDIO').lecturas, COSTA)).toBeGreaterThan(ipo(demo('BAJO').lecturas, COSTA));
    for (const nivel of ['BAJO', 'MEDIO', 'ALTO', 'MUY_ALTO'] as Nivel[]) {
      expect(ipo(demo(nivel).lecturas, COSTA)).toBeGreaterThan(ipo(demo(nivel).lecturas, ALTA));
    }
  });

  it('hay reincidencia en pocas zonas y ninguna en la zona alta', () => {
    const zonas = reincidentes(demo('ALTO').lecturas);
    expect(zonas.length).toBeGreaterThanOrEqual(1);
    expect(zonas.every((z) => ZONAS_FOCO.includes(z))).toBe(true);
  });

  it('las lecturas caen dentro de la geocerca y con huevos solo si hay agua', () => {
    for (const l of demo().lecturas) {
      const metros = Math.hypot((l.lng - l.trampa.lng) * 111_000, (l.lat - l.trampa.lat) * 111_000);
      expect(metros).toBeLessThan(15);
      expect(l.estado === 'SECA' && l.huevos > 0).toBe(false);
    }
  });

  it('privacidad: reportes redondeados, ciudadanos ficticios, dos por persona y día como mucho', () => {
    const { reportes, lecturas } = demo();
    const porDia = new Map<string, number>();
    for (const r of reportes) {
      expect(r.usuario_id).toMatch(/^sim-ciudadano-\d\d$/);
      for (const v of [r.lng, r.lat]) expect(Math.round(v * 1000) / 1000).toBe(v);
      const clave = `${r.usuario_id}|${new Date(r.creado_en.getTime() - 5 * 3_600_000).toISOString().slice(0, 10)}`;
      porDia.set(clave, (porDia.get(clave) ?? 0) + 1);
    }
    expect(Math.max(...porDia.values())).toBeLessThanOrEqual(2);
    expect(JSON.stringify({ reportes, lecturas })).not.toMatch(/@/);
    expect(lecturas.filter((l) => l.tecnico_id === 4).length).toBeGreaterThan(0);
    expect(lecturas.every((l) => l.tecnico_id === 4 || l.tecnico_id >= 900_000)).toBe(true);
  });

  it('cada registro tiene un UUID distinto', () => {
    const { lecturas, reportes } = demo();
    const ids = [...lecturas, ...reportes].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((id) => /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/.test(id))).toBe(true);
  });
});

describe('geobase de demostración', () => {
  const { lecturas } = demo();
  const datos = geobaseDemo(manifiesto, lecturas);

  it('usa las mismas zonas y ovitrampas; los focos son las lecturas positivas', () => {
    expect([datos.barrios.length, datos.ovitrampas.length]).toEqual([manifiesto.zonas.length, manifiesto.trampas.length]);
    expect(datos.focos).toHaveLength(lecturas.filter((l) => l.huevos > 0).length);
    expect(datos.barrios.slice(0, 5).map((b) => b._id)).toEqual(['barrio-01', 'barrio-02', 'barrio-03', 'barrio-04', 'barrio-05']);
  });

  it('cada ovitrampa dice cuántas lecturas tiene, para no confundir «sin focos» con «sin lecturas»', () => {
    expect(datos.ovitrampas.reduce((s, o) => s + o.lecturas!, 0)).toBe(lecturas.length);
    expect(datos.ovitrampas.filter((o) => o.canton === 'Balsas').every((o) => o.lecturas === 0)).toBe(false);
  });

  it('todo lleva cantón, lote y SIMULADO; las viviendas siguen siendo solo las de Machala', () => {
    const todos = [...datos.barrios, ...datos.ovitrampas, ...datos.focos, ...datos.viviendas];
    expect(todos.every((d) => d.source === 'SIMULADO' && d.lote === 'datos-demo' && !!d.canton)).toBe(true);
    expect(datos.viviendas).toHaveLength(300);
    expect(datos.viviendas.every((v) => v.canton === 'Machala')).toBe(true);
    for (const v of datos.viviendas) {
      expect(datos.barrios.slice(0, 5).some((b) => dentro(v.ubicacion.coordinates, b.geometria.coordinates[0]))).toBe(true);
    }
  });
});
