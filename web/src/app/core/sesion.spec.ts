import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { token } from '../testing/pruebas';
import { AVISO_INACTIVIDAD_MS, CLAVE_SESION, INACTIVIDAD_MS, Sesion, decodificarToken } from './sesion';

const ahora = () => Math.floor(Date.now() / 1000);

describe('Sesion', () => {
  let sesion: Sesion;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    sesion = TestBed.inject(Sesion);
    http = TestBed.inject(HttpTestingController);
  });
  afterEach(() => {
    sesion.usar(null);
    vi.useRealTimers();
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  const entrar = async (rol: string) => {
    const r = sesion.entrar('a@b.ec', 'clave');
    const peticion = http.expectOne('http://127.0.0.1:8080/api/auth/login');
    expect(peticion.request.body).toEqual({ email: 'a@b.ec', password: 'clave' });
    peticion.flush({ accessToken: token({ rol }) });
    return r;
  };

  it('lee el id, el rol y el vencimiento del token', () => {
    expect(decodificarToken(token({ sub: '9', rol: 'SUPERVISOR', exp: 123 }))).toEqual({
      id: '9', email: 'a@b.ec', rol: 'SUPERVISOR', exp: 123,
    });
    expect(decodificarToken('basura')).toBeNull();
    expect(decodificarToken(token({ rol: undefined }))).toBeNull();
  });

  it.each(['SUPERVISOR', 'ADMIN'])('%s entra y el token queda en sessionStorage, nunca en localStorage', async (rol) => {
    expect(await entrar(rol)).toBe(true);
    expect(sesion.usuario()?.rol).toBe(rol);
    expect(sesion.token).toBeTruthy();
    expect(JSON.parse(sessionStorage.getItem(CLAVE_SESION)!).token).toBe(sesion.token);
    expect(JSON.stringify({ ...localStorage })).not.toContain(sesion.token);
  });

  it.each(['TECNICO', 'CIUDADANO'])('%s no entra: el token se descarta', async (rol) => {
    expect(await entrar(rol)).toBe(false);
    expect(sesion.usuario()).toBeNull();
    expect(sesion.token).toBeNull();
  });

  it('avisa 2 minutos antes y al vencer vuelve al login recordando la pantalla', async () => {
    vi.useFakeTimers();
    const router = TestBed.inject(Router);
    const ir = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    vi.spyOn(router, 'url', 'get').mockReturnValue('/mapa');
    sesion.usar(token({ exp: ahora() + 300 }));
    expect(sesion.porVencer()).toBe(false);

    await vi.advanceTimersByTimeAsync(181_000);
    expect(sesion.porVencer()).toBe(true);
    expect(sesion.usuario()).not.toBeNull();

    await vi.advanceTimersByTimeAsync(120_000);
    expect(sesion.usuario()).toBeNull();
    expect(sesion.porVencer()).toBe(false);
    expect(ir).toHaveBeenCalledWith(['/login'], { queryParams: { volver: '/mapa' } });
  });

  it('cerrar cancela los temporizadores', async () => {
    vi.useFakeTimers();
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    sesion.usar(token({ exp: ahora() + 300 }));
    sesion.usar(null);
    await vi.advanceTimersByTimeAsync(400_000);
    expect(ir).not.toHaveBeenCalled();
    expect(sesion.porVencer()).toBe(false);
  });

  describe('inactividad', () => {
    const largo = () => token({ exp: ahora() + 24 * 3600 });
    const preparar = () => {
      vi.useFakeTimers();
      const router = TestBed.inject(Router);
      const ir = vi.spyOn(router, 'navigate').mockResolvedValue(true);
      vi.spyOn(router, 'url', 'get').mockReturnValue('/alertas');
      sesion.usar(largo());
      return ir;
    };

    it('avisa un minuto antes y cierra al cumplirse el tiempo, recordando la pantalla', async () => {
      const ir = preparar();
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS - 1);
      expect(sesion.porInactividad()).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(sesion.porInactividad()).toBe(true);
      expect(sesion.usuario()).not.toBeNull();

      await vi.advanceTimersByTimeAsync(AVISO_INACTIVIDAD_MS);
      expect(sesion.usuario()).toBeNull();
      expect(sesion.porInactividad()).toBe(false);
      expect(ir).toHaveBeenCalledWith(['/login'], { queryParams: { volver: '/alertas' } });
    });

    it('la actividad reinicia la cuenta', async () => {
      preparar();
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS - 1000);
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS - 1);
      expect(sesion.porInactividad()).toBe(false);
      expect(sesion.usuario()).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(sesion.porInactividad()).toBe(true);
    });

    it('con el aviso a la vista, la actividad no lo descarta; seguir() sí y reinicia', async () => {
      preparar();
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS);
      expect(sesion.porInactividad()).toBe(true);
      document.dispatchEvent(new Event('pointerdown'));
      expect(sesion.porInactividad()).toBe(true);

      sesion.seguir();
      expect(sesion.porInactividad()).toBe(false);
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - 1);
      expect(sesion.usuario()).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(sesion.usuario()).toBeNull();
    });

    it('cerrar la sesión deja de vigilar', async () => {
      const ir = preparar();
      sesion.usar(null);
      document.dispatchEvent(new Event('keydown'));
      await vi.advanceTimersByTimeAsync(2 * INACTIVIDAD_MS);
      expect(ir).not.toHaveBeenCalled();
      expect(sesion.porInactividad()).toBe(false);
    });
  });

  describe('al recargar', () => {
    const MIN = 60_000;
    /** Lo que hace el navegador: se pierde la memoria y queda sessionStorage. */
    const recargar = () => {
      TestBed.resetTestingModule();
      TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      sesion = TestBed.inject(Sesion);
      sesion.restaurar();
    };
    const guardado = () => JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? 'null');
    const guardar = (valor: unknown) => sessionStorage.setItem(CLAVE_SESION, typeof valor === 'string' ? valor : JSON.stringify(valor));
    const largo = (rol = 'ADMIN') => token({ rol, exp: ahora() + 24 * 3600 });
    const mover = (x: number, y = 10) => document.dispatchEvent(new MouseEvent('pointermove', { screenX: x, screenY: y }));

    beforeEach(() => {
      vi.useFakeTimers();
      vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    });

    it('sigue dentro con el mismo token', () => {
      const t = largo();
      sesion.usar(t);
      recargar();
      expect(sesion.token).toBe(t);
      expect(sesion.usuario()?.rol).toBe('ADMIN');
    });

    it('no alarga la cuenta: a los 14 min y medio sale el aviso y cierra a los 15', async () => {
      sesion.usar(largo());
      await vi.advanceTimersByTimeAsync(10 * MIN);
      recargar();
      expect(sesion.porInactividad()).toBe(false);
      await vi.advanceTimersByTimeAsync(3 * MIN);
      recargar();
      await vi.advanceTimersByTimeAsync(1.5 * MIN);
      recargar();
      expect(sesion.porInactividad()).toBe(true);
      await vi.advanceTimersByTimeAsync(0.5 * MIN - 1);
      expect(sesion.usuario()).not.toBeNull();
      await vi.advanceTimersByTimeAsync(1);
      expect(sesion.usuario()).toBeNull();
      expect(guardado()).toBeNull();
    });

    it('tras 15 min pide entrar y borra lo guardado', () => {
      guardar({ token: largo(), actividad: Date.now() - INACTIVIDAD_MS });
      recargar();
      expect(sesion.usuario()).toBeNull();
      expect(guardado()).toBeNull();
    });

    it.each([
      ['token vencido', () => ({ token: token({ exp: ahora() }), actividad: Date.now() })],
      ['rol ajeno al panel', () => ({ token: largo('TECNICO'), actividad: Date.now() })],
      ['hora futura', () => ({ token: largo(), actividad: Date.now() + MIN })],
      ['sin hora', () => ({ token: largo() })],
      ['token ilegible', () => ({ token: 'x', actividad: Date.now() })],
      ['JSON roto', () => '{'],
      ['JSON nulo', () => 'null'],
    ])('descarta y borra: %s', (_, valor) => {
      guardar(valor());
      recargar();
      expect(sesion.usuario()).toBeNull();
      expect(sessionStorage.getItem(CLAVE_SESION)).toBeNull();
    });

    it('conserva el aviso de vencimiento del token', async () => {
      sesion.usar(token({ rol: 'ADMIN', exp: ahora() + 300 }));
      recargar();
      await vi.advanceTimersByTimeAsync(181_000);
      expect(sesion.porVencer()).toBe(true);
    });

    it('mover el ratón cuenta; el primer movimiento y el puntero quieto no', async () => {
      sesion.usar(largo());
      const inicio = guardado().actividad;
      await vi.advanceTimersByTimeAsync(5 * MIN);
      recargar();
      mover(50);
      mover(50);
      expect(guardado().actividad).toBe(inicio);
      mover(51);
      expect(guardado().actividad).toBe(inicio + 5 * MIN);
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS - 1);
      expect(sesion.porInactividad()).toBe(false);
    });

    it('registra como mucho una vez por segundo', async () => {
      sesion.usar(largo());
      const inicio = guardado().actividad;
      mover(1);
      await vi.advanceTimersByTimeAsync(999);
      mover(2);
      expect(guardado().actividad).toBe(inicio);
      await vi.advanceTimersByTimeAsync(1);
      mover(3);
      expect(guardado().actividad).toBe(inicio + 1000);
    });

    it('con el aviso a la vista, mover el ratón no lo descarta', async () => {
      sesion.usar(largo());
      mover(1);
      await vi.advanceTimersByTimeAsync(INACTIVIDAD_MS - AVISO_INACTIVIDAD_MS);
      mover(2);
      expect(sesion.porInactividad()).toBe(true);
    });

    // El equipo suspendido no ejecuta temporizadores: solo salta la hora
    it.each([
      ['un gesto', () => document.dispatchEvent(new Event('keydown'))],
      ['volver a la pestaña', () => document.dispatchEvent(new Event('visibilitychange'))],
      ['seguir()', () => sesion.seguir()],
    ])('tras suspender el equipo más de 15 min, %s cierra en vez de renovar', (_, gesto) => {
      sesion.usar(largo());
      vi.setSystemTime(Date.now() + INACTIVIDAD_MS);
      gesto();
      expect(sesion.usuario()).toBeNull();
      expect(guardado()).toBeNull();
    });

    it('volver a la pestaña antes de tiempo no cuenta como actividad', async () => {
      sesion.usar(largo());
      const inicio = guardado().actividad;
      await vi.advanceTimersByTimeAsync(MIN);
      document.dispatchEvent(new Event('visibilitychange'));
      expect(sesion.usuario()).not.toBeNull();
      expect(guardado().actividad).toBe(inicio);
    });

    it('salir borra lo guardado y recargar pide entrar', () => {
      sesion.usar(largo());
      sesion.salir();
      expect(guardado()).toBeNull();
      expect(sesion.token).toBeNull();
      recargar();
      expect(sesion.usuario()).toBeNull();
    });

    it('sin almacenamiento sigue en memoria', () => {
      for (const m of ['setItem', 'getItem', 'removeItem'] as const) {
        vi.spyOn(Storage.prototype, m).mockImplementation(() => {
          throw new DOMException('bloqueado', 'SecurityError');
        });
      }
      sesion.usar(largo());
      expect(sesion.usuario()).not.toBeNull();
      document.dispatchEvent(new Event('keydown'));
      sesion.usar(null);
      expect(() => sesion.restaurar()).not.toThrow();
      expect(sesion.usuario()).toBeNull();
    });
  });

  describe('otras pestañas', () => {
    const esperarMensaje = () => new Promise((r) => setTimeout(r, 50));
    const preparar = () => {
      const ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
      sesion.usar(token({ sub: '7', rol: 'ADMIN' }));
      return ir;
    };
    const otra = async (usuario: string) => {
      const canal = new BroadcastChannel(CLAVE_SESION);
      canal.postMessage({ salir: usuario });
      await esperarMensaje();
      canal.close();
    };

    it('salir avisa a las demás', async () => {
      preparar();
      const canal = new BroadcastChannel(CLAVE_SESION);
      const recibido = vi.fn();
      canal.onmessage = (e) => recibido(e.data);
      sesion.salir();
      await esperarMensaje();
      canal.close();
      expect(recibido).toHaveBeenCalledWith({ salir: '7' });
    });

    it('si la misma persona sale en otra pestaña, esta también', async () => {
      const ir = preparar();
      await otra('7');
      expect(sesion.usuario()).toBeNull();
      expect(sessionStorage.getItem(CLAVE_SESION)).toBeNull();
      expect(ir).toHaveBeenCalledWith('/login');
    });

    it('la salida de otra persona no la afecta', async () => {
      preparar();
      await otra('8');
      expect(sesion.usuario()).not.toBeNull();
    });
  });
});
