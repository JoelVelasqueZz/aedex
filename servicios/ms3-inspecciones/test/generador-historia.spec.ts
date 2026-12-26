import { ClimaSemanal, armarEntradas, corteDe, leerEntradas, lluviaRetrasada } from '../src/demo/entradas';
import { semanaDeInstalacion } from '../src/demo/calendario';
import { LECTURA_ATIPICA, Manifiesto, generar, huellaDe } from '../src/demo/generador';
import { Nivel, semanasDemo } from '../src/demo/pronostico';
import { simularDemo } from '../src/demo/simular';
import { ALTURA_ZONA, PLAN_INTERVENCIONES, efectoIntervencion, factorAltura } from '../src/demo/territorio';

const AHORA = new Date('2026-12-23T12:00:00Z');
/** Todas las zonas con altura conocida, con diez ovitrampas cada una. */
const CANTON: Record<string, string> = { 'el-guabo': 'El Guabo', 'santa-rosa': 'Santa Rosa', 'las-lajas': 'Las Lajas' };
const cantonDe = (id: string) => {
  const s = id.slice(4);
  return Object.entries(CANTON).find(([k]) => s.startsWith(k))?.[1] ?? s.split('-')[0];
};
const manifiesto: Manifiesto = {
  lote: 'datos-demo',
  zonas: Object.keys(ALTURA_ZONA).map((id) => ({ id, canton: cantonDe(id), nombre: id, geom: { type: 'Polygon', coordinates: [[]] } })),
  trampas: Object.keys(ALTURA_ZONA).flatMap((id, i) =>
    Array.from({ length: 10 }, (_, j) => ({
      objeto_id: `${id}-${j}`, nombre: `${id}-${j}`, firma: '', zona_id: id, lng: -79.9 + i * 0.01, lat: -3.3 - j * 0.001, actualizado_en: '',
    }))),
};
const demo = (lluvia?: (number | null)[], ahora = AHORA, nivel: Nivel = 'ALTO') =>
  generar({ manifiesto, pronostico: semanasDemo(ahora).map((semana) => ({ semana, nivel, casos: 60 })), ahora, tecnicoDemo: 4, lluvia });
type Lecturas = ReturnType<typeof demo>['lecturas'];
const huevos = (l: Lecturas) => l.reduce((s, x) => s + x.huevos, 0);
const de = (l: Lecturas, zona: string) => l.filter((x) => x.trampa.zona_id === zona);

describe('la historia de los datos simulados', () => {
  it('todos los cantones tienen al menos 8 lecturas en cada una de las dos últimas semanas completas', () => {
    const { lecturas } = demo();
    const semanas = semanasDemo(AHORA).slice(14, 16);
    const cantones = [...new Set(manifiesto.zonas.map((z) => z.canton))];
    expect(cantones).toHaveLength(14);
    for (const s of semanas) {
      for (const c of cantones) {
        const n = lecturas.filter((l) => cantonDe(l.trampa.zona_id) === c && l.timestamp >= s.desde && l.timestamp < s.hasta).length;
        expect([c, s.id, n >= 8]).toEqual([c, s.id, true]);
      }
    }
  });

  it('a más altura, menos huevos: costa > media montaña > Atahualpa > casi nada en Chilla', () => {
    for (let m = 0; m < 2600; m += 100) expect(factorAltura(m + 100)).toBeLessThan(factorAltura(m));
    const { lecturas } = demo();
    const ipo = (min: number, max: number) => {
      const l = lecturas.filter((x) => ALTURA_ZONA[x.trampa.zona_id] >= min && ALTURA_ZONA[x.trampa.zona_id] < max);
      return l.filter((x) => x.huevos > 0).length / l.length;
    };
    const franjas = [ipo(0, 100), ipo(300, 900), ipo(1000, 1300), ipo(1500, 1600), ipo(2300, 2600)];
    expect([...franjas].sort((a, b) => b - a)).toEqual(franjas);
    expect(franjas[4]).toBeLessThan(0.03);
  });

  it('con más lluvia dos o tres semanas antes hay más huevos', () => {
    const lluvia = Array.from({ length: 17 }, (_, w) => (w < 9 ? 10 : 120));
    const [seca, humeda] = [lluvia, [...lluvia].reverse()].map((l) => {
      const primeras = demo(l).lecturas.filter((x) => x.timestamp < semanasDemo(AHORA)[9].desde);
      return huevos(primeras);
    });
    expect(humeda).toBeGreaterThan(seca);
  });

  it('una intervención baja los huevos cuatro semanas y luego rebotan solo en parte', () => {
    expect([1, 2, 3, 4].every((n) => efectoIntervencion(n) <= 0.5)).toBe(true);
    expect(efectoIntervencion(0)).toBe(1);
    expect(efectoIntervencion(6)).toBeGreaterThan(efectoIntervencion(3));
    expect(efectoIntervencion(30)).toBeLessThan(1);

    const { lecturas, intervenciones } = demo();
    expect(intervenciones).toHaveLength(PLAN_INTERVENCIONES.length);
    const semanas = semanasDemo(AHORA);
    let [antes, despues] = [0, 0];
    for (const { zona, semana } of PLAN_INTERVENCIONES) {
      const en = (a: number, b: number) => huevos(de(lecturas, zona).filter((l) => l.timestamp >= semanas[a].desde && l.timestamp < semanas[b].hasta));
      antes += en(semana - 2, semana);
      despues += en(semana + 1, semana + 3);
    }
    expect(despues).toBeLessThan(antes * 0.6);
  });

  it('hay semanas sin visita, trampas secas, envíos tardíos y un valor atípico; nada llega en el futuro', () => {
    const { lecturas, reportes } = demo();
    const visitas = new Set(lecturas.map((l) => `${l.trampa.zona_id} ${semanasDemo(AHORA).findIndex((s) => l.timestamp < s.hasta)}`));
    // Sin contar las semanas anteriores a la primera lectura de cada zona
    const instalada = semanaDeInstalacion(manifiesto);
    const debidas = manifiesto.zonas.reduce((s, z) => s + 16 - instalada.get(z.id)!, 0);
    const faltan = debidas - visitas.size;
    expect(faltan).toBeGreaterThan(5);
    expect(faltan).toBeLessThan(60);
    expect(lecturas.some((l) => l.estado === 'SECA')).toBe(true);
    const tarde = lecturas.filter((l) => l.recibido_en > l.timestamp).length / lecturas.length;
    expect(tarde).toBeGreaterThan(0.03);
    expect(tarde).toBeLessThan(0.1);
    const altas = lecturas.filter((l) => l.huevos >= 180);
    expect(altas.map((l) => l.trampa.zona_id)).toEqual([LECTURA_ATIPICA.zona]);
    expect(lecturas.every((l) => l.recibido_en >= l.timestamp && l.recibido_en < AHORA)).toBe(true);
    expect(reportes.every((r) => !r.revision || r.revision.actualizado_en < AHORA)).toBe(true);
  });

  it('los reportes llevan cantón y pasan por varios estados de revisión', () => {
    const { reportes } = demo();
    expect(reportes.every((r) => r.canton)).toBe(true);
    const estados = new Set(reportes.map((r) => r.revision?.estado ?? 'RECIBIDO'));
    expect([...estados].sort()).toEqual(['ATENDIDO', 'DESCARTADO', 'EN_REVISION', 'POR_CORREGIR', 'RECIBIDO']);
  });
});

describe('fecha final y repetición', () => {
  const real = new Date('2026-12-23T20:00:00Z');

  it('la fecha es un parámetro; sin ella, hoy en Ecuador', () => {
    expect(corteDe('2026-12-10', real)).toEqual({ fecha: '2026-12-10', ahora: new Date('2026-12-10T12:00:00Z') });
    expect(corteDe(undefined, real).fecha).toBe('2026-12-23');
    // A las 02:00 UTC en Ecuador todavía es el día anterior
    expect(corteDe(undefined, new Date('2026-12-24T02:00:00Z')).fecha).toBe('2026-12-23');
    // Antes de las 07:00 no se inventan horas que aún no llegan
    expect(corteDe(undefined, new Date('2026-12-23T08:00:00Z')).ahora).toEqual(new Date('2026-12-23T08:00:00Z'));
    for (const mala of ['2026-02-30', '23/12/2026', 'ayer']) expect(() => corteDe(mala, real)).toThrow('AAAA-MM-DD');
  });

  const pronostico = {
    estimaciones: [],
    pronostico: semanasDemo(new Date('2027-01-15T12:00:00Z')).map((s) => ({
      anio: Number(s.id.slice(0, 4)), semana: Number(s.id.slice(5)), nivelRiesgo: 'MEDIO' as Nivel, casos: 50,
    })),
  };
  const clima: ClimaSemanal[] = [2024, 2025, 2026].flatMap((anio) =>
    Array.from({ length: 52 }, (_, i) => ({ anio, semana: i + 1, lluviaMm: anio === 2026 ? 100 : 40 }))).filter((c) => c.anio < 2026 || c.semana <= 49);

  it.each(['2026-12-10', '2026-12-23', '2027-01-15'])('hasta el %s: mismas entradas, misma huella y 17 semanas', (fecha) => {
    const { ahora } = corteDe(fecha, new Date('2027-02-01T12:00:00Z'));
    const entradas = JSON.parse(JSON.stringify(armarEntradas(fecha, ahora, pronostico, clima)));
    const simular = () => simularDemo({ manifiesto, entradas, ahora, tecnico: 4 });
    expect(simular()).toEqual(simular());
    expect(simular().semanas).toHaveLength(17);
    expect(simular().huella).toMatch(/^[0-9a-f]{16}$/);
    // El técnico no cambia los datos: simular da la misma huella que sembrar
    expect(simularDemo({ manifiesto, entradas, ahora, tecnico: 0 }).huella).toBe(simular().huella);
  });

  it('otra fecha da otros datos', () => {
    expect(huellaDe(demo())).not.toBe(huellaDe(demo(undefined, new Date('2026-12-10T12:00:00Z'))));
  });

  it('la lluvia es la de 2 y 3 semanas antes; si falta, el promedio de otros años y avisa', () => {
    const { valores, avisos } = lluviaRetrasada(clima, new Date('2027-01-15T12:00:00Z'));
    expect(valores[0]).toBe(100); // semana 2026-38: usa la 36 y la 35
    expect(valores[16]).toBe(40); // 2027-02: usa la 52 y la 51, que aún no existen
    expect(avisos).toContain('Sin lluvia de la semana 2026-52: se usa el promedio de esa semana en otros años');
  });

  it('un archivo de otra fecha no se acepta', () => {
    const entradas = armarEntradas('2026-12-23', AHORA, pronostico, clima);
    expect(() => leerEntradas(entradas, new Date('2026-12-10T12:00:00Z'))).toThrow('ActualizarEntradas');
  });
});
