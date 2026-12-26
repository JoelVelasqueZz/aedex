import { dispositivoDe, instalacionPara } from './dispositivo';

const n = (userAgent: string, maxTouchPoints = 0) => ({ userAgent, maxTouchPoints });

describe('dispositivo', () => {
  it.each([
    ['Android', n('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile Safari/537.36', 5), 'android'],
    ['iPhone', n('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1', 5), 'iphone'],
    ['iPad que dice ser iPad', n('Mozilla/5.0 (iPad; CPU OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1', 5), 'iphone'],
    ['iPad que dice ser Mac', n('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', 5), 'iphone'],
    ['Mac', n('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Version/18.1 Safari/605.1.15', 0), 'computadora'],
    ['Windows táctil', n('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/131.0 Safari/537.36', 10), 'computadora'],
  ])('reconoce %s', (_, navegador, esperado) => expect(dispositivoDe(navegador)).toBe(esperado));

  it('el QR lleva a la página de este mismo sitio, no a una versión concreta', () => {
    expect(instalacionPara('computadora', { apkUrl: '/descargas/aedex-1.1.0.apk' }, 'https://aedex.ejemplo')).toEqual({ tipo: 'qr', url: 'https://aedex.ejemplo/instalar' });
  });
});
