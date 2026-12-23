import { Trampa } from '../core/trampas';
import { EstadoTrampa } from './progreso';
import { enOrden, puntoCardinal, rumbo } from './siguiente';

const t = (nombre: string, lat: number, lng: number, estado: EstadoTrampa = 'PENDIENTE') => ({
  estado,
  trampa: { objeto_id: nombre.toLowerCase(), nombre, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: { type: 'Point', coordinates: [lng, lat] } } as Trampa,
});
const AQUI = { lat: -3.26, lng: -79.96 };
const AHORA = new Date('2026-12-22T15:00:00Z');
const lectura = (id: string, ultima_lectura: string | null) => ({ objeto_id: id, nombre: null, zona_id: 'z', ultima_lectura });
const nombres = (l: { trampa: Trampa }[]) => l.map((c) => c.trampa.nombre);

describe('la siguiente ovitrampa', () => {
  const lejos = t('LEJOS', -3.3, -79.96);
  const cerca = t('CERCA', -3.261, -79.96);
  const media = t('MEDIA', -3.27, -79.96);

  it('con ubicación propone la más cercana por leer', () => {
    const orden = enOrden([lejos, media, cerca], [], AQUI, AHORA);
    expect(nombres(orden)).toEqual(['CERCA', 'MEDIA', 'LEJOS']);
    expect(orden[0].metros).toBeCloseTo(111, -1);
  });

  it('sin ubicación propone la que lleva más tiempo sin lectura, con las nunca leídas delante', () => {
    const lecturas = [lectura('cerca', '2026-12-20T15:00:00Z'), lectura('media', '2026-12-10T15:00:00Z'), lectura('lejos', null)];
    expect(nombres(enOrden([cerca, media, lejos], lecturas, null, AHORA))).toEqual(['LEJOS', 'MEDIA', 'CERCA']);
  });

  it('no propone las ya visitadas ni las rechazadas, y deja para el final las que hoy leyó otra persona', () => {
    const items = [cerca, media, lejos, t('HECHA', -3.26, -79.96, 'VISITADA'), t('MAL', -3.26, -79.96, 'RECHAZADA')];
    expect(nombres(enOrden(items, [lectura('cerca', '2026-12-22T09:00:00Z')], AQUI, AHORA))).toEqual(['MEDIA', 'LEJOS', 'CERCA']);
  });

  it('propone antes las que faltan esta semana que una más cercana ya leída en ella', () => {
    // El 22 es martes: la semana empezó el domingo 20
    const lecturas = [lectura('cerca', '2026-12-20T15:00:00Z'), lectura('media', '2026-12-19T15:00:00Z')];
    const orden = enOrden([cerca, media, lejos], lecturas, AQUI, AHORA);
    expect(nombres(orden)).toEqual(['MEDIA', 'LEJOS', 'CERCA']);
    expect(orden.map((c) => c.leidaEstaSemana)).toEqual([false, false, true]);
  });

  it('no inventa cuándo se leyó si no lo sabe', () => {
    expect(enOrden([cerca], [], AQUI, AHORA)[0].dias).toBeUndefined();
    expect(enOrden([cerca], [lectura('cerca', null)], AQUI, AHORA)[0].dias).toBeNull();
  });

  it('dice hacia dónde queda', () => {
    expect(puntoCardinal(rumbo(AQUI, { lat: -3.2, lng: -79.96 }))).toBe('norte');
    expect(puntoCardinal(rumbo(AQUI, { lat: -3.26, lng: -79.9 }))).toBe('este');
    expect(puntoCardinal(rumbo(AQUI, { lat: -3.3, lng: -80.0 }))).toBe('suroeste');
    expect(puntoCardinal(359)).toBe('norte');
  });
});
