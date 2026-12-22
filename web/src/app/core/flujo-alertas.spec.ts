import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { Alerta } from './alertas-api';
import { FlujoAlertas, lectorSSE } from './flujo-alertas';
import { token } from '../testing/pruebas';
import { Sesion } from './sesion';
import { servidorSSE } from '../testing/pruebas-sse';

describe('Lector SSE', () => {
  it('junta los trozos, une varias líneas de datos e ignora comentarios', () => {
    const eventos: object[] = [];
    const reintentos: number[] = [];
    const leer = lectorSSE((e) => eventos.push(e), (ms) => reintentos.push(ms));
    leer('retry: 3000\n\n: latido\n\nid: a1\r');
    leer('\nevent: alerta\ndata: {"x":\ndata: 1}\n');
    expect(eventos).toEqual([]);
    leer('\ndata: suelto\n\n');
    expect(reintentos).toEqual([3000]);
    expect(eventos).toEqual([
      { evento: 'alerta', datos: '{"x":\n1}', id: 'a1' },
      { evento: 'message', datos: 'suelto', id: 'a1' },
    ]);
  });
});

describe('Flujo de alertas', () => {
  let flujo: FlujoAlertas;
  let servidor: ReturnType<typeof servidorSSE>;
  let recibidas: string[];

  const avanzar = (ms = 0) => vi.advanceTimersByTimeAsync(ms);
  const alerta = (id: string) => `id: ${id}\nevent: alerta\ndata: ${JSON.stringify({ id, severidad: 'ALTA' } as Alerta)}\n\n`;

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    vi.spyOn(Math, 'random').mockReturnValue(0);
    servidor = servidorSSE();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient()] });
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(Sesion).usar(token());
    flujo = TestBed.inject(FlujoAlertas);
    recibidas = [];
    flujo.alRecibir((a) => recibidas.push(a.id));
    TestBed.tick();
  });

  afterEach(() => {
    flujo.cerrar();
    TestBed.inject(Sesion).usar(null);
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const abrir = async () => {
    flujo.conectar();
    await avanzar();
  };

  it('manda el token en la cabecera y nunca en la URL', async () => {
    await abrir();
    const [c] = servidor.conexiones;
    expect(c.url).toBe('http://127.0.0.1:8080/api/notificaciones/stream');
    expect(c.cabeceras['Authorization']).toBe(`Bearer ${TestBed.inject(Sesion).token}`);
    expect(c.url).not.toContain(TestBed.inject(Sesion).token!);
    expect(c.cabeceras['Last-Event-ID']).toBeUndefined();
    expect(flujo.estado()).toBe('abierto');
  });

  it('no repite una alerta y reanuda con Last-Event-ID', async () => {
    await abrir();
    servidor.conexiones[0].enviar(alerta('a1') + alerta('a1') + alerta('a2'));
    await avanzar();
    servidor.conexiones[0].terminar();
    await avanzar();
    expect(flujo.estado()).toBe('reconectando');
    await avanzar(1000);
    expect(servidor.conexiones).toHaveLength(2);
    expect(servidor.conexiones[1].cabeceras['Last-Event-ID']).toBe('a2');
    servidor.conexiones[1].enviar(alerta('a2') + alerta('a3'));
    await avanzar();
    expect(recibidas).toEqual(['a1', 'a2', 'a3']);
    expect(flujo.estado()).toBe('abierto');
    expect(flujo.reconexiones()).toBe(1);
  });

  it('espera cada vez más entre intentos fallidos, con tope de 30 s', async () => {
    servidor.responder = 503;
    await abrir();
    for (const espera of [1000, 2000, 4000, 8000, 16000, 30000, 30000]) {
      const antes = servidor.conexiones.length;
      await avanzar(espera - 1);
      expect(servidor.conexiones).toHaveLength(antes);
      await avanzar(1);
      expect(servidor.conexiones).toHaveLength(antes + 1);
    }
  });

  it('respeta el retry del servidor como mínimo', async () => {
    await abrir();
    servidor.conexiones[0].enviar('retry: 3000\n\n');
    await avanzar();
    servidor.conexiones[0].terminar();
    await avanzar(2999);
    expect(servidor.conexiones).toHaveLength(1);
    await avanzar(1);
    expect(servidor.conexiones).toHaveLength(2);
  });

  it('sin latido durante 60 s da la conexión por muerta', async () => {
    await abrir();
    await avanzar(60_000);
    expect(flujo.estado()).toBe('reconectando');
    await avanzar(1000);
    expect(servidor.conexiones).toHaveLength(2);
  });

  it('un 403 no se reintenta', async () => {
    servidor.responder = 403;
    await abrir();
    await avanzar(120_000);
    expect(servidor.conexiones).toHaveLength(1);
    expect(flujo.estado()).toBe('cerrado');
  });

  const nadaPendiente = async () => {
    expect(servidor.conexiones.at(-1)!.signal.aborted).toBe(true);
    expect(flujo.estado()).toBe('cerrado');
    const hechas = servidor.conexiones.length;
    await avanzar(300_000);
    expect(servidor.conexiones).toHaveLength(hechas);
    expect(vi.getTimerCount()).toBe(0);
  };

  it('al cerrar sesión se corta, sin temporizadores colgados', async () => {
    await abrir();
    TestBed.inject(Sesion).usar(null);
    TestBed.tick();
    await avanzar();
    await nadaPendiente();
    expect(servidor.conexiones[0].cancelado()).toBe(true);
  });

  it('al vencer el token se corta y no vuelve a conectar', async () => {
    TestBed.inject(Sesion).usar(token({ exp: Math.floor(Date.now() / 1000) + 10 }));
    TestBed.tick();
    await abrir();
    await avanzar(10_000);
    TestBed.tick();
    await avanzar();
    await nadaPendiente();
  });

  it('al salir durante una espera de reconexión no queda nada pendiente', async () => {
    servidor.responder = 503;
    await abrir();
    flujo.cerrar();
    TestBed.inject(Sesion).usar(null);
    TestBed.tick();
    await avanzar();
    await nadaPendiente();
  });

  describe('con un 401', () => {
    const responder401 = (codigo?: string) => {
      const normal = globalThis.fetch;
      let soltar!: () => void;
      const espera = new Promise<void>((r) => (soltar = r));
      vi.stubGlobal('fetch', async () => {
        vi.stubGlobal('fetch', normal);
        await espera;
        return new Response(JSON.stringify({ codigo }), { status: 401 });
      });
      return soltar;
    };

    it('del corte, cierra la sesión y deja dicho que la cuenta cambió', async () => {
      const soltar = responder401('CUENTA_CAMBIADA');
      await abrir();
      soltar();
      await avanzar();
      expect(TestBed.inject(Sesion).usuario()).toBeNull();
      expect(TestBed.inject(Sesion).motivo()).toContain('Tu cuenta cambió');
    });

    it('tardío del token anterior, reconecta con el nuevo sin cerrar la sesión', async () => {
      const soltar = responder401('CUENTA_CAMBIADA');
      await abrir();
      TestBed.inject(Sesion).usar(token({ rol: 'SUPERVISOR' }));
      soltar();
      await avanzar(1000);
      expect(TestBed.inject(Sesion).usuario()?.rol).toBe('SUPERVISOR');
      expect(servidor.conexiones[0].cabeceras['Authorization']).toBe(`Bearer ${TestBed.inject(Sesion).token}`);
    });
  });
});
