import { CIUDADANOS, PERSONAS, RUTAS, SUPERVISORES, TECNICOS, altasDe, enJornada, esLaborable, minutoDelDia } from '../src/demo/calendario';
import { TIPOS_CRIADERO, TRANSICIONES } from '../src/dominio';
import { FOTOS_DE_OVITRAMPA, Manifiesto, USOS_POR_FOTO, azarDe, generar } from '../src/demo/generador';
import { semanasDemo } from '../src/demo/pronostico';

/** Ovitrampas por zona del catálogo de tag-service (ms2-etiquetas/src/demo/catalogo.ts). */
const TAMANOS: Record<string, number> = {
  'sim-machala-centro': 6, 'sim-machala-la-providencia': 5, 'sim-machala-las-brisas': 5, 'sim-machala-el-bosque': 5,
  'sim-machala-puerto-bolivar': 4, 'sim-huaquillas-este': 5, 'sim-huaquillas-oeste': 5, 'sim-santa-rosa-norte': 5, 'sim-santa-rosa-sur': 5,
  'sim-pasaje-norte': 5, 'sim-pasaje-sur': 5, 'sim-el-guabo': 6, 'sim-arenillas': 6, 'sim-pinas': 7, 'sim-portovelo': 7, 'sim-zaruma': 7,
  'sim-balsas': 7, 'sim-marcabeli': 10, 'sim-machala-el-cambio': 5, 'sim-machala-9-de-mayo': 4, 'sim-machala-jubones': 4,
  'sim-machala-el-retiro': 3, 'sim-huaquillas-hualtaco': 4, 'sim-huaquillas-union-lojana': 4, 'sim-huaquillas-milton-reyes': 3,
  'sim-santa-rosa-bellamaria': 3, 'sim-el-guabo-barbones': 4, 'sim-arenillas-palmales': 4, 'sim-pinas-moromoro': 3,
  'sim-portovelo-curtincapa': 3, 'sim-zaruma-huertas': 3, 'sim-balsas-bellamaria': 3, 'sim-atahualpa-paccha': 8,
  'sim-atahualpa-ayapamba': 2, 'sim-chilla': 10, 'sim-las-lajas-la-victoria': 7, 'sim-las-lajas-la-libertad': 3,
};
const zonas = Object.values(RUTAS).flat();
const CANTONES: [string, string][] = [
  ['machala', 'Machala'], ['huaquillas', 'Huaquillas'], ['arenillas', 'Arenillas'], ['las-lajas', 'Las Lajas'], ['santa-rosa', 'Santa Rosa'],
  ['atahualpa', 'Atahualpa'], ['pasaje', 'Pasaje'], ['el-guabo', 'El Guabo'], ['chilla', 'Chilla'], ['pinas', 'Piñas'],
  ['portovelo', 'Portovelo'], ['zaruma', 'Zaruma'], ['balsas', 'Balsas'], ['marcabeli', 'Marcabelí'],
];
const manifiesto: Manifiesto = {
  lote: 'datos-demo',
  zonas: zonas.map((id) => ({ id, canton: CANTONES.find(([k]) => id.slice(4).startsWith(k))![1], nombre: id, geom: { type: 'Polygon', coordinates: [[]] } })),
  trampas: zonas.flatMap((id) => Array.from({ length: TAMANOS[id] }, (_, j) => ({
    objeto_id: `${id}-${j}`, nombre: `${id}-${j}`, firma: '', zona_id: id, lng: -79.9, lat: -3.3, actualizado_en: '',
  }))),
};
const demo = (fecha: string) => {
  const ahora = new Date(`${fecha}T12:00:00Z`);
  return { ahora, ...generar({ manifiesto, pronostico: semanasDemo(ahora).map((semana) => ({ semana, nivel: 'ALTO', casos: 60 })), ahora, tecnicoDemo: 0 }) };
};
/** Miércoles, sábado, domingo, lunes y cambio de año: cualquier día puede ser la víspera de la defensa. */
const FECHAS = ['2026-12-23', '2026-12-26', '2026-12-27', '2026-12-28', '2027-01-02', '2027-01-13', '2027-01-20'];

describe.each(FECHAS)('jornada y personas, hasta el %s', (fecha) => {
  const { ahora, lecturas, reportes, instalaciones } = demo(fecha);
  const semanas = semanasDemo(ahora);
  const altas = altasDe(semanas, azarDe());

  it('visitas e instalaciones de lunes a viernes, de 08:00 a 16:30 y sin feriados', () => {
    const horas = [...lecturas.map((l) => l.timestamp), ...instalaciones.map((i) => i.en)];
    expect(horas.filter((h) => !enJornada(h))).toEqual([]);
    expect(horas.filter((h) => minutoDelDia(h) >= 12 * 60 + 30 && minutoDelDia(h) < 13 * 60 + 30)).toEqual([]);
    expect(lecturas.length).toBeGreaterThan(manifiesto.trampas.length * 11);
  });

  it('cada técnico va solo a sus zonas y nunca está en dos sitios a la vez', () => {
    for (const t of TECNICOS) {
      const suyas = lecturas.filter((l) => l.tecnico === t);
      expect([...new Set(suyas.map((l) => l.trampa.zona_id))].sort()).toEqual([...RUTAS[t]].sort());
      const orden = suyas.sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
      orden.slice(1).forEach((l, i) => {
        const minutos = (l.timestamp.getTime() - orden[i].timestamp.getTime()) / 60_000;
        expect(minutos).toBeGreaterThan(l.trampa.zona_id === orden[i].trampa.zona_id ? 5 : 12);
      });
    }
  });

  it('todo ocurre en orden: alta del técnico, instalación, visitas; alta de la persona, reporte, revisión', () => {
    const puesta = new Map(instalaciones.map((i) => [i.objeto_id, i]));
    expect(puesta.size).toBe(manifiesto.trampas.length);
    expect(instalaciones.every((i) => i.en > altas[i.tecnico] && i.en >= semanas[0].desde && i.en < semanas[1].hasta)).toBe(true);
    expect(lecturas.every((l) => l.timestamp > puesta.get(l.trampa.objeto_id)!.en && l.tecnico === puesta.get(l.trampa.objeto_id)!.tecnico)).toBe(true);
    for (const r of reportes) {
      expect(altas[r.usuario_id] < r.creado_en).toBe(true);
      if (!r.revision) continue;
      const { historial, estado, actualizado_en } = r.revision;
      expect([historial[historial.length - 1].estado, historial[historial.length - 1].en]).toEqual([estado, actualizado_en]);
      let [previo, cuando]: [keyof typeof TRANSICIONES, Date] = ['RECIBIDO', r.creado_en];
      for (const h of historial) {
        expect(TRANSICIONES[previo]).toContain(h.estado);
        expect(h.en > cuando && h.en < ahora && enJornada(h.en) && SUPERVISORES.includes(h.revisor_id!)).toBe(true);
        [previo, cuando] = [h.estado as keyof typeof TRANSICIONES, h.en];
      }
    }
  });

  it('los reportes antiguos están cerrados y los de los últimos días, abiertos', () => {
    const dias = (r: (typeof reportes)[number]) => (ahora.getTime() - r.creado_en.getTime()) / 86_400_000;
    expect(reportes.filter((r) => dias(r) > 25).every((r) => ['ATENDIDO', 'DESCARTADO'].includes(r.revision?.estado ?? ''))).toBe(true);
    expect(reportes.filter((r) => dias(r) < 7).some((r) => !r.revision || r.revision.estado === 'EN_REVISION')).toBe(true);
    expect(reportes.length).toBeGreaterThan(110);
    expect(reportes.length).toBeLessThanOrEqual(125);
  });

  it('fotos: unos 50 reportes, ninguna más de 3 veces ni dos veces en un cantón, y nunca de «Otro»', () => {
    const con = reportes.filter((r) => r.conFoto);
    expect(con.length).toBeGreaterThanOrEqual(45);
    expect(con.length).toBeLessThanOrEqual(50);
    const usos = new Map<string, number>();
    for (const r of con) usos.set(`${r.tipo_criadero} ${r.foto}`, (usos.get(`${r.tipo_criadero} ${r.foto}`) ?? 0) + 1);
    expect(Math.max(...usos.values())).toBeLessThanOrEqual(USOS_POR_FOTO);
    expect(usos.size).toBe((TIPOS_CRIADERO.length - 1) * 3);
    expect(new Set(con.map((r) => `${r.canton} ${r.tipo_criadero} ${r.foto}`)).size).toBe(con.length);
    expect(con.some((r) => r.tipo_criadero === 'OTRO')).toBe(false);
    expect(reportes.every((r) => r.conFoto === (r.foto !== undefined))).toBe(true);
  });

  it('una de cada diez visitas lleva foto, las cuatro por igual y siempre la misma en cada ovitrampa', () => {
    const con = lecturas.filter((l) => l.foto !== undefined);
    const usos = [0, 1, 2, 3].map((n) => con.filter((l) => l.foto === n).length);
    expect(usos).toEqual(Array(4).fill(Math.floor(lecturas.length / 40)));
    // La foto no contradice lo registrado: agua siempre, y huevos solo si se ven
    expect(con.every((l) => l.estado === 'CON_AGUA' && l.huevos > 0 === FOTOS_DE_OVITRAMPA[l.foto!].huevos)).toBe(true);
    const deTrampa = new Map<string, Set<number>>();
    for (const l of con) deTrampa.set(l.trampa.objeto_id, (deTrampa.get(l.trampa.objeto_id) ?? new Set()).add(l.foto!));
    expect([...deTrampa.values()].every((s) => s.size === 1)).toBe(true);
  });
});

describe('personas y feriados', () => {
  it('son 2 supervisores, 8 técnicos y 40 ciudadanos, y ninguna zona tiene dos técnicos', () => {
    expect([SUPERVISORES.length, TECNICOS.length, CIUDADANOS.length, new Set(PERSONAS).size]).toEqual([2, 8, 40, 50]);
    expect(new Set(zonas).size).toBe(zonas.length);
    expect([...zonas].sort()).toEqual(Object.keys(TAMANOS).sort());
  });

  it('cada técnico lleva entre 20 y 35 ovitrampas, y entre todos las 185', () => {
    const carga = TECNICOS.map((t) => RUTAS[t].reduce((n, z) => n + TAMANOS[z], 0));
    expect(carga).toEqual([20, 21, 21, 20, 23, 30, 30, 20]);
    expect(carga.reduce((a, b) => a + b, 0)).toBe(185);
  });

  it('los feriados y los fines de semana no son laborables', () => {
    const a = (dia: string) => esLaborable(new Date(`${dia}T15:00:00Z`));
    expect(['2026-10-09', '2026-11-02', '2026-11-03', '2026-12-25', '2027-01-01', '2026-12-26', '2026-12-27'].filter(a)).toEqual([]);
    expect(['2026-10-08', '2026-11-04', '2026-12-24', '2026-12-28'].filter(a)).toHaveLength(4);
  });
});
