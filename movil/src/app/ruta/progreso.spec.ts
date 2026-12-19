import { Pendiente } from '../cola/cola';
import { EstadoTrampa, distanciaLegible, estadoTrampa, filtrar, progreso, tipoLegible } from './progreso';

const AHORA = new Date(2026, 11, 13, 15, 0);
const AYER = new Date(2026, 11, 12, 15, 0);

const enCola = (objeto_id: string, estado: Pendiente['estado'], creado = AHORA.getTime()) =>
  ({ id: `${objeto_id}-${estado}`, creado, estado, datos: { objeto_id } }) as Pendiente;

describe('estadoTrampa', () => {
  const nada = new Set<string>();

  it('sin visita ni cola está pendiente', () => {
    expect(estadoTrampa('a', nada, [], AHORA)).toBe('PENDIENTE');
  });

  it('está visitada si se registró hoy en el teléfono', () => {
    expect(estadoTrampa('a', new Set(['a']), [], AHORA)).toBe('VISITADA');
  });

  it('una captura de hoy aún sin enviar ya cuenta como visita', () => {
    expect(estadoTrampa('a', nada, [enCola('a', 'pendiente')], AHORA)).toBe('VISITADA');
  });

  it('una captura de ayer sin enviar no cuenta como visita de hoy', () => {
    expect(estadoTrampa('a', nada, [enCola('a', 'pendiente', AYER.getTime())], AHORA)).toBe('PENDIENTE');
  });

  it('un rechazo pide atención aunque sea de ayer o haya visita', () => {
    expect(estadoTrampa('a', new Set(['a']), [enCola('a', 'rechazada', AYER.getTime())], AHORA)).toBe('RECHAZADA');
  });

  it('ignora lo de otras trampas y las mayúsculas del identificador', () => {
    expect(estadoTrampa('a', nada, [enCola('b', 'rechazada')], AHORA)).toBe('PENDIENTE');
    expect(estadoTrampa('ab', nada, [enCola('AB', 'rechazada')], AHORA)).toBe('RECHAZADA');
  });
});

describe('progreso', () => {
  it('cuenta solo las visitadas, no las rechazadas', () => {
    expect(progreso(['VISITADA', 'RECHAZADA', 'PENDIENTE', 'VISITADA'])).toEqual({ hechas: 2, total: 4, fraccion: 0.5 });
  });

  it('sin trampas no divide por cero', () => {
    expect(progreso([])).toEqual({ hechas: 0, total: 0, fraccion: 0 });
  });
});

describe('filtrar', () => {
  const item = (id: string, zona_id: string, estado: EstadoTrampa) => ({ id, trampa: { zona_id }, estado });
  const items = [item('1', 'norte', 'PENDIENTE'), item('2', 'norte', 'VISITADA'), item('3', 'sur', 'PENDIENTE')];
  const ids = (f: { zona: string; estado: EstadoTrampa | '' }) => filtrar(items, f).map((i) => i.id);

  it('sin filtro devuelve todo', () => expect(ids({ zona: '', estado: '' })).toEqual(['1', '2', '3']));
  it('filtra por zona', () => expect(ids({ zona: 'norte', estado: '' })).toEqual(['1', '2']));
  it('filtra por estado', () => expect(ids({ zona: '', estado: 'PENDIENTE' })).toEqual(['1', '3']));
  it('combina zona y estado', () => expect(ids({ zona: 'norte', estado: 'VISITADA' })).toEqual(['2']));
});

describe('textos', () => {
  it.each([
    [null, ''],
    [0, '0 m'],
    [184.4, '184 m'],
    [999.6, '1,0 km'],
    [2345, '2,3 km'],
  ])('distancia %s se lee «%s»', (metros, texto) => expect(distanciaLegible(metros)).toBe(texto));

  it('traduce el tipo de objeto y no enseña códigos desconocidos', () => {
    expect(tipoLegible('OVITRAMPA')).toBe('Ovitrampa');
    expect(tipoLegible('PUNTO_CRITICO')).toBe('Punto crítico');
    expect(tipoLegible('VIVIENDA')).toBe('Vivienda');
    expect(tipoLegible('OTRO_TIPO')).toBe('Punto de control');
  });
});

describe('búsqueda por código de trampa', () => {
  const item = (objeto_id: string, nombre: string) => ({
    trampa: { objeto_id, nombre, zona_id: 'z' },
    estado: 'PENDIENTE' as const,
  });
  const items = [item('a1b2c3d4-0000', 'OV-D01'), item('ffff0000-1111', 'OV-D02')];
  const buscar = (codigo: string) => filtrar(items, { zona: '', estado: '', codigo }).map((i) => i.trampa.nombre);

  it('encuentra por el nombre o el identificador, sin distinguir mayúsculas ni espacios', () => {
    expect(buscar(' ov-d02 ')).toEqual(['OV-D02']);
    expect(buscar('A1B2')).toEqual(['OV-D01']);
    expect(buscar('')).toHaveLength(2);
    expect(buscar('zz')).toEqual([]);
  });
});
