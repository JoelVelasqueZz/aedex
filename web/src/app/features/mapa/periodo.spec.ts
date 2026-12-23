import { Lecturas, densidadDe, eleccionInicial, enLapso, lapsoDe, ovitrampasDe, prioridades, semanas, soloDelRegistro, ultimosDias, ventana } from './periodo';
import { Densidad, Elemento } from './tipos';

const AHORA = Date.parse('2026-12-22T15:00:00Z');
const foco = (ovitrampa_id: string, fecha: string, huevos: number, barrio_id = 'b1') =>
  ({ id: `f-${ovitrampa_id}-${fecha}`, properties: { ovitrampa_id, fecha, huevos, barrio_id } }) as unknown as Elemento;
const trampa = (id: string) => ({ id, properties: {} }) as unknown as Elemento;
const lecturas = (lista: [string, string, number][], conocidas: string[], lapso = ultimosDias(AHORA)): Lecturas => ({
  ...lapso,
  lista: lista.map(([nombre, fecha, huevos]) => ({ nombre, fecha: Date.parse(fecha), huevos })),
  conocidas: new Set(conocidas),
});
const estados = (o: Elemento[]) => Object.fromEntries(o.map((x) => [x.id, x.properties.lectura]));

describe('Periodo del mapa', () => {
  it('abre en los últimos 7 días; sin focos en ellos, en la última semana que tiene', () => {
    expect(eleccionInicial([foco('a', '2026-12-20T10:00:00Z', 5)], AHORA)).toBe('dias');
    const vieja = eleccionInicial([foco('a', '2026-11-24T10:00:00Z', 5), foco('a', '2026-12-01T10:00:00Z', 5)], AHORA);
    expect(enLapso([foco('a', '2026-12-01T10:00:00Z', 5)], lapsoDe(vieja, AHORA))).toHaveLength(1);
    expect(eleccionInicial([], AHORA)).toBe('dias');
  });

  it('los últimos 7 días son hoy y los seis anteriores, por fecha de Ecuador', () => {
    expect(new Date(ultimosDias(AHORA).desde).toISOString()).toBe('2026-12-16T05:00:00.000Z');
    // A las 23:00 en Ecuador ya es el día siguiente en UTC
    expect(new Date(ultimosDias(Date.parse('2026-12-23T04:00:00Z')).desde).toISOString()).toBe('2026-12-16T05:00:00.000Z');
  });

  it('un foco con fecha futura no decide el periodo', () => {
    expect(eleccionInicial([foco('a', '2027-03-01T10:00:00Z', 5)], AHORA)).toBe('dias');
  });

  it('la ventana son 12 semanas seguidas que terminan en la actual, o en la última con datos si son viejos', () => {
    const v = ventana([foco('a', '2026-12-20T10:00:00Z', 5)], AHORA);
    expect(v).toHaveLength(12);
    for (let i = 1; i < v.length; i++) expect(v[i].desde).toBe(v[i - 1].hasta);
    expect(v.at(-1)!.desde <= AHORA && AHORA < v.at(-1)!.hasta).toBe(true);
    const vieja = Date.parse('2026-03-10T10:00:00Z');
    const antes = ventana([foco('a', '2026-03-10T10:00:00Z', 5)], AHORA).at(-1)!;
    expect(antes.desde <= vieja && vieja < antes.hasta).toBe(true);
  });

  it('sin lecturas no se inventa cuántas se leyeron', () => {
    const v = ventana([], AHORA);
    expect(semanas(v, [], null, new Set(['a'])).every((s) => s.leidas === null)).toBe(true);
    const l = lecturas([['a', '2026-12-21T10:00:00Z', 0], ['a', '2026-12-22T10:00:00Z', 0], ['de-otro-canton', '2026-12-21T10:00:00Z', 0]], ['a'], { desde: v[0].desde, hasta: v.at(-1)!.hasta });
    expect(semanas(v, [], l, new Set(['a'])).at(-1)!.leidas).toBe(1);
  });
});

describe('Qué se sabe de cada ovitrampa', () => {
  const lapso = ultimosDias(AHORA);
  const TODAS = ['con', 'sin', 'falta', 'otra'].map(trampa);
  const FOCOS = [foco('con', '2026-12-20T10:00:00Z', 30)];

  it('con huevos, leída sin huevos, sin lectura y sin lectura conocida son cuatro cosas', () => {
    const l = lecturas([['con', '2026-12-20T10:00:00Z', 30], ['sin', '2026-12-21T10:00:00Z', 0]], ['con', 'sin', 'falta']);
    expect(estados(ovitrampasDe(TODAS, FOCOS, l, lapso))).toEqual({ con: 'con-huevos', sin: 'sin-huevos', falta: 'sin-lectura', otra: 'desconocida' });
  });

  it('si la consulta falló, o no cubre el periodo, nadie sale como leída sin huevos', () => {
    const esperado = { con: 'con-huevos', sin: 'desconocida', falta: 'desconocida', otra: 'desconocida' };
    expect(estados(ovitrampasDe(TODAS, FOCOS, null, lapso))).toEqual(esperado);
    const corta = lecturas([['sin', '2026-12-21T10:00:00Z', 0]], ['con', 'sin', 'falta'], { desde: lapso.desde + 1, hasta: lapso.hasta });
    expect(estados(ovitrampasDe(TODAS, FOCOS, corta, lapso))).toEqual(esperado);
  });

  it('una lectura con huevos cuyo foco no se ve no pasa a «sin huevos»', () => {
    const l = lecturas([['sin', '2026-12-21T10:00:00Z', 12]], ['sin']);
    expect(estados(ovitrampasDe([trampa('sin')], [], l, lapso))).toEqual({ sin: 'con-huevos' });
  });

  it('del registro se añaden solo las que el mapa base no trae, en su barrio si lo hay', () => {
    const activa = (nombre: string, zona: string) => ({ nombre, zona, canton: 'Machala', lugar: [0, 0] as [number, number] });
    const nuevas = soloDelRegistro([activa('a', 'Uno'), activa('b', 'Uno'), activa('c', 'Otra')], new Set(['a']), new Map([['b1', 'Uno']]));
    expect(nuevas.map((o) => [o.id, o.properties.barrio_id, o.properties.nombre])).toEqual([['b', 'b1', 'Uno'], ['c', undefined, 'Otra']]);
  });

  it('las prioridades van por huevos y dejan fuera a las que no tienen', () => {
    const focos = [foco('a', '2026-12-20T10:00:00Z', 20), foco('b', '2026-12-20T10:00:00Z', 90), foco('a', '2026-12-21T10:00:00Z', 60)];
    const lista = prioridades(ovitrampasDe(['a', 'b', 'c'].map(trampa), focos, null, lapso), { media: 30, alta: 80 });
    expect(lista.map((p) => [p.id, p.huevos, p.severidad])).toEqual([['b', 90, 'ALTA'], ['a', 60, 'MEDIA']]);
    expect(lista[1].elemento.properties.fecha).toBe('2026-12-21T10:00:00.000Z');
  });

  it('la densidad se recalcula con los focos del periodo', () => {
    const base = [{ barrio_id: 'b1', nombre: 'Uno', area_km2: 2 }, { barrio_id: 'b2', nombre: 'Dos', area_km2: 1 }] as unknown as Densidad[];
    const [uno, dos] = densidadDe(base, [foco('a', '2026-12-20T10:00:00Z', 20), foco('a', '2026-12-21T10:00:00Z', 40)]);
    expect([uno.focos, uno.huevos, uno.ovitrampas_con_focos, uno.focos_por_km2, uno.huevos_por_km2]).toEqual([2, 60, 1, 1, 30]);
    expect([dos.focos, dos.focos_por_km2]).toEqual([0, 0]);
  });
});
