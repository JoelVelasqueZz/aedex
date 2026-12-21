import { Capacitor } from '@capacitor/core';
import { environment } from '../../environments/environment';
import { esApiPropia, urlApi } from './api';

describe('urlApi: la app solo habla con el gateway', () => {
  afterEach(() => vi.restoreAllMocks());

  it('en el navegador la base está vacía (las rutas son relativas y las resuelve el proxy)', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(false);
    expect(urlApi()).toBe('');
    expect(esApiPropia('/api/trampas')).toBe(true);
    expect(esApiPropia('https://otro.example/api/trampas')).toBe(false);
  });

  it('en Android la base es el gateway, sin puertos de servicios sueltos', () => {
    vi.spyOn(Capacitor, 'isNativePlatform').mockReturnValue(true);
    expect(urlApi()).toBe(environment.gateway);
    expect(environment.gateway).toMatch(/:8080$/);
    expect(esApiPropia(`${environment.gateway}/api/auth/login`)).toBe(true);
    expect(esApiPropia('http://localhost:8083/api/trampas')).toBe(false);
  });

  it('el entorno no conserva las URL por servicio de antes', () => {
    expect(Object.keys(environment).sort()).toEqual(['gateway', 'production']);
  });
});
