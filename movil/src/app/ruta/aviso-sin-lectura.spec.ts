import { TestBed } from '@angular/core/testing';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Preferencias } from '../core/preferencias';
import { AvisoSinLectura, ID_AVISO_SIN_LECTURA, opcionesAvisoSinLectura, proximaHora } from './aviso-sin-lectura';

vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: { requestPermissions: vi.fn(), checkPermissions: vi.fn(), schedule: vi.fn(), cancel: vi.fn() },
}));

const plugin = vi.mocked(LocalNotifications);
const nativo = (si: boolean) => vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(si);

describe('aviso de ovitrampas sin lectura', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
    plugin.checkPermissions.mockResolvedValue({ display: 'granted' } as never);
    plugin.requestPermissions.mockResolvedValue({ display: 'granted' } as never);
  });
  afterEach(() => vi.restoreAllMocks());

  it('programa a las 8:00: hoy si aún no pasaron, mañana si ya', () => {
    expect(proximaHora(new Date(2026, 11, 21, 6, 30)).getTime()).toBe(new Date(2026, 11, 21, 8, 0).getTime());
    expect(proximaHora(new Date(2026, 11, 21, 8, 0)).getTime()).toBe(new Date(2026, 11, 22, 8, 0).getTime());
    expect(proximaHora(new Date(2026, 11, 21, 15, 0)).getTime()).toBe(new Date(2026, 11, 22, 8, 0).getTime());
  });

  it('habla solo de ovitrampas y de días; sin ninguna atrasada no hay aviso', () => {
    const ahora = new Date(2026, 11, 21, 15, 0);
    expect(opcionesAvisoSinLectura(0, 7, ahora)).toBeNull();
    const uno = opcionesAvisoSinLectura(1, 7, ahora)!.notifications[0];
    expect(uno.id).toBe(ID_AVISO_SIN_LECTURA);
    expect(uno.body).toBe('1 ovitrampa lleva más de 7 días sin lectura.');
    expect(opcionesAvisoSinLectura(4, 14, ahora)!.notifications[0].body).toBe('4 ovitrampas llevan más de 14 días sin lectura.');
    expect(JSON.stringify(opcionesAvisoSinLectura(4, 7, ahora))).not.toMatch(/caso|dengue|persona/i);
  });

  it('en el navegador no hace nada', async () => {
    nativo(false);
    const a = TestBed.inject(AvisoSinLectura);
    expect(await a.activar(3, 7)).toBe('no-disponible');
    expect(plugin.schedule).not.toHaveBeenCalled();
  });

  it('sin permiso no se activa ni se programa', async () => {
    nativo(true);
    plugin.requestPermissions.mockResolvedValue({ display: 'denied' } as never);
    const a = TestBed.inject(AvisoSinLectura);
    expect(await a.activar(3, 7)).toBe('sin-permiso');
    expect(TestBed.inject(Preferencias).avisoSinLectura()).toBe(false);
    expect(plugin.schedule).not.toHaveBeenCalled();
  });

  it('activado, reemplaza el aviso anterior en cada cálculo y lo quita si ya no hay atrasadas', async () => {
    nativo(true);
    const a = TestBed.inject(AvisoSinLectura);
    expect(await a.activar(3, 7)).toBe('activado');
    expect(TestBed.inject(Preferencias).avisoSinLectura()).toBe(true);
    expect(plugin.schedule).toHaveBeenCalledTimes(1);

    await a.sincronizar(5, 7, new Date(2026, 11, 21, 15, 0));
    expect(plugin.schedule).toHaveBeenCalledTimes(2);
    expect(plugin.cancel).toHaveBeenLastCalledWith({ notifications: [{ id: ID_AVISO_SIN_LECTURA }] });

    plugin.schedule.mockClear();
    await a.sincronizar(0, 7);
    expect(plugin.schedule).not.toHaveBeenCalled();
    expect(plugin.cancel).toHaveBeenCalled();
  });

  it('apagado no programa nada, aunque haya atrasadas', async () => {
    nativo(true);
    const a = TestBed.inject(AvisoSinLectura);
    await a.sincronizar(5, 7);
    expect(plugin.schedule).not.toHaveBeenCalled();
    await a.desactivar();
    expect(plugin.cancel).toHaveBeenCalledWith({ notifications: [{ id: ID_AVISO_SIN_LECTURA }] });
  });

  it('un fallo del plugin no rompe la pantalla', async () => {
    nativo(true);
    const a = TestBed.inject(AvisoSinLectura);
    await a.activar(1, 7);
    plugin.schedule.mockRejectedValue(new Error('boom'));
    await expect(a.sincronizar(2, 7)).resolves.toBeUndefined();
  });
});
