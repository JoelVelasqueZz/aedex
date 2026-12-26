import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { CARGAR_GOOGLE } from '../../core/google';
import { Sesion } from '../../core/sesion';
import { Tema } from '../../core/tema';
import { token } from '../../testing/pruebas';
import { CARGAR_ESCENA } from '../../relieve/relieve';
import { Login } from './login';

describe('Login', () => {
  let vista: ComponentFixture<Login>;
  let api: HttpTestingController;
  let destino: ReturnType<typeof vi.spyOn>;

  const INICIO = 'http://127.0.0.1:8080/api/auth/google/inicio';
  const crear = async (volver?: string, inicio: object = { activo: false }) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    destino = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Login);
    if (volver !== undefined) vista.componentRef.setInput('volver', volver);
    api.expectOne(INICIO).flush(inicio);
    await vista.whenStable();
  };
  const el = <T extends Element>(s: string) => (vista.nativeElement as HTMLElement).querySelector<T & HTMLElement>(s)!;
  const enviar = async (estado: number, cuerpo: object) => {
    for (const [id, valor] of [['email', 'a@b.ec'], ['password', 'clave-123']]) {
      const campo = el<HTMLInputElement>(`#${id}`) as HTMLInputElement;
      campo.value = valor;
      campo.dispatchEvent(new Event('input'));
    }
    el<HTMLButtonElement>('button[type=submit]').click();
    api.expectOne('http://127.0.0.1:8080/api/auth/login').flush(cuerpo, { status: estado, statusText: 'x' });
    await vista.whenStable();
  };

  it('cada campo tiene su etiqueta', async () => {
    await crear();
    expect(el('label[for=email]').textContent).toContain('Correo');
    expect(el('label[for=password]').textContent).toContain('Contraseña');
  });

  it('entra y vuelve a la pantalla de la que venía', async () => {
    await crear('/mapa');
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/mapa');
  });

  it.each(['//malo.example', 'https://malo.example'])('no sigue un destino externo (%s)', async (volver) => {
    await crear(volver);
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/');
  });

  it('un TECNICO va a «Sin acceso»', async () => {
    await crear('/mapa');
    await enviar(200, { accessToken: token({ rol: 'TECNICO' }) });
    expect(destino).toHaveBeenCalledWith('/sin-acceso');
  });

  it.each([
    [401, 'Correo o contraseña incorrectos'],
    [429, 'Demasiados intentos'],
    [503, 'No se pudo conectar'],
  ])('con %i muestra «%s» como alerta', async (estado, mensaje) => {
    await crear();
    await enviar(estado, {});
    expect(el('[role=alert]').textContent).toContain(mensaje);
    expect(destino).not.toHaveBeenCalled();
  });

  it('una cuenta desactivada lo dice, sin culpar a la contraseña', async () => {
    await crear();
    await enviar(403, { detail: 'Tu cuenta está desactivada' });
    expect(el('[role=alert]').textContent).toContain('Tu cuenta está desactivada. Habla con administración.');
  });

  it('tras un corte explica por qué hay que entrar otra vez, hasta que se entra', async () => {
    await crear();
    expect(el('[role=status]')).toBeNull();
    vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    TestBed.inject(Sesion).expirar('Tu cuenta cambió. Entra de nuevo.');
    await vista.whenStable();
    expect(el('[role=status]').textContent).toContain('Tu cuenta cambió. Entra de nuevo.');
    await enviar(200, { accessToken: token() });
    expect(TestBed.inject(Sesion).motivo()).toBe('');
  });

  it('no envía con campos vacíos', async () => {
    await crear();
    el<HTMLButtonElement>('button[type=submit]').click();
    await vista.whenStable();
    api.expectNone('http://127.0.0.1:8080/api/auth/login');
    expect(el('[role=alert]').textContent).toContain('Escribe tu correo y tu contraseña');
  });

  it('la portada dice qué es y de quién es el relieve, y antes de entrar solo pregunta si Google está activo', async () => {
    await crear();
    expect(el('.marca').textContent).toContain('Vigilancia del dengue en El Oro');
    expect(el('.legal').textContent).toContain('Copernicus DEM');
    expect(el('.legal').textContent).toContain('CONALI');
    // Es un relieve: no enseña barrios, focos ni ninguna otra cifra del sistema
    expect((vista.nativeElement as HTMLElement).textContent).not.toMatch(/\d+\s*(focos|ovitrampas|barrios)|(focos|ovitrampas|barrios)\s*\d+/);
    api.verify();
  });

  it('sin 3D queda la imagen fija del mismo relieve y se puede entrar igual', async () => {
    await crear();
    expect(el<HTMLImageElement>('app-relieve img').getAttribute('src')).toBe('relieve/entrada.webp');
    expect(el('app-relieve canvas')).toBeNull();
    await enviar(200, { accessToken: token() });
    expect(destino).toHaveBeenCalledWith('/');
  });

  describe('gráficos 3D', () => {
    /** Un equipo con tarjeta gráfica, y una escena que no se descarga de verdad. */
    const conTarjeta = () => {
      vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ getExtension: () => null } as never);
      const cargar = vi.fn(() => new Promise<never>(() => {}));
      TestBed.overrideProvider(CARGAR_ESCENA, { useValue: cargar });
      return cargar;
    };
    const enlace = () => el<HTMLButtonElement>('.enlace') as HTMLButtonElement;
    afterEach(() => {
      vi.restoreAllMocks();
      localStorage.clear();
    });

    it('en modo ligero sale la imagen fija y no se descarga el 3D', async () => {
      localStorage.setItem('vt-panel-preferencias', JSON.stringify({ graficos: 'ligero' }));
      const cargar = conTarjeta();
      await crear();
      expect(el<HTMLImageElement>('.fondo img').getAttribute('src')).toBe('relieve/entrada.webp');
      expect(el('app-relieve')).toBeNull();
      expect(cargar).not.toHaveBeenCalled();
      expect(enlace().textContent).toContain('Activar 3D');
    });

    it('de noche, la imagen fija también es la del relieve de noche', async () => {
      localStorage.setItem('vt-panel-preferencias', JSON.stringify({ graficos: 'ligero' }));
      conTarjeta();
      await crear();
      TestBed.inject(Tema).elegir('oscuro');
      await vista.whenStable();
      expect(el<HTMLImageElement>('.fondo img').getAttribute('src')).toBe('relieve/entrada-oscura.webp');
      TestBed.inject(Tema).elegir('sistema');
      TestBed.tick();
    });

    it('«Desactivar 3D» y «Activar 3D» cambian al momento y se recuerdan', async () => {
      const cargar = conTarjeta();
      await crear();
      expect(el('app-relieve canvas')).toBeTruthy();
      expect(cargar).toHaveBeenCalledTimes(1);
      const guardado = () => JSON.parse(localStorage.getItem('vt-panel-preferencias')!).graficos;
      expect(enlace().textContent).toContain('Desactivar 3D');
      enlace().click();
      await vista.whenStable();
      expect(el('app-relieve')).toBeNull();
      expect(guardado()).toBe('ligero');
      enlace().click();
      await vista.whenStable();
      expect(el('app-relieve canvas')).toBeTruthy();
      expect(guardado()).toBe('auto');
    });
  });

  describe('con Google', () => {
    const GOOGLE = 'http://127.0.0.1:8080/api/auth/google';
    const ACTIVO = { activo: true, clientId: 'cliente', nonce: 'n1' };
    const googleToken = `x.${btoa(JSON.stringify({ email: 'ana@gmail.com' }))}.y`;
    let gis: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn> };
    let cargar: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      gis = { initialize: vi.fn(), renderButton: vi.fn((sitio: HTMLElement) => sitio.append('Continuar con Google')) };
      cargar = vi.fn(async () => gis);
      TestBed.overrideProvider(CARGAR_GOOGLE, { useValue: cargar });
    });
    const boton = () => el('app-boton-google');
    const elegir = () => gis.initialize.mock.calls.at(-1)![0].callback({ credential: googleToken });
    const responder = async (estado: number, cuerpo: object) => {
      const p = api.expectOne(GOOGLE);
      p.flush(cuerpo, { status: estado, statusText: 'x' });
      await vista.whenStable();
      return p.request;
    };

    it('sin credenciales no hay botón ni se descarga nada de Google', async () => {
      await crear();
      expect(cargar).not.toHaveBeenCalled();
      expect(boton().textContent!.trim()).toBe('');
      expect(document.querySelector('script[src*="google"]')).toBeNull();
    });

    it('si Google no carga, tampoco hay botón y se entra con contraseña', async () => {
      cargar.mockRejectedValue(new Error('sin red'));
      await crear(undefined, ACTIVO);
      expect(boton().textContent!.trim()).toBe('');
      await enviar(200, { accessToken: token() });
      expect(destino).toHaveBeenCalledWith('/');
    });

    it('el botón va rectangular, con el ancho del hueco (400 como máximo), y se redibuja al cambiar de tema o de ancho sin volver a conectar', async () => {
      let avisar = () => {};
      vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { avisar = f; } observe() {} disconnect() {} });
      try {
        const ultimo = () => gis.renderButton.mock.calls.at(-1)![1];
        const medir = async (px: number, ancho: number) => {
          Object.defineProperty(boton(), 'clientWidth', { value: px, configurable: true });
          avisar();
          await vi.waitFor(() => expect(ultimo().width).toBe(ancho));
        };
        await crear(undefined, ACTIVO);
        TestBed.inject(Tema).elegir('claro');
        await medir(334, 334);
        expect(ultimo()).toMatchObject({ shape: 'rectangular', logo_alignment: 'center', theme: 'outline' });
        expect(boton().querySelector('.oscuro')).toBeNull();
        await medir(618, 400);
        await medir(278, 278);
        TestBed.inject(Tema).elegir('oscuro');
        await vista.whenStable();
        expect(ultimo()).toMatchObject({ shape: 'rectangular', theme: 'filled_black', width: 276 }); // más 1 px de borde por lado
        expect(boton().querySelector('.oscuro')).not.toBeNull();
        expect(gis.initialize).toHaveBeenCalledTimes(1);
      } finally {
        TestBed.inject(Tema).elegir('sistema');
        vi.unstubAllGlobals();
      }
    });

    it('entra con lo que diga el servidor, sin pedir nunca que se cree una cuenta', async () => {
      await crear('/mapa', ACTIVO);
      expect(gis.initialize.mock.calls[0][0]).toMatchObject({ client_id: 'cliente', nonce: 'n1' });
      expect(boton().textContent).toContain('Continuar con Google');
      elegir();
      const pedido = await responder(200, { accessToken: token() });
      expect(pedido.body).toEqual({ googleToken, crear: false });
      expect(destino).toHaveBeenCalledWith('/mapa');
    });

    it('un ciudadano acaba en «Sin acceso» y sin sesión', async () => {
      await crear(undefined, ACTIVO);
      elegir();
      await responder(200, { accessToken: token({ rol: 'CIUDADANO' }) });
      expect(destino).toHaveBeenCalledWith('/sin-acceso');
      expect(TestBed.inject(Sesion).usuario()).toBeNull();
    });

    it('un correo con cuenta pide su contraseña una vez y los une', async () => {
      await crear(undefined, ACTIVO);
      elegir();
      await responder(409, { codigo: 'CORREO_CON_CUENTA' });
      const correo = el<HTMLInputElement>('#email') as HTMLInputElement;
      const clave = el<HTMLInputElement>('#password') as HTMLInputElement;
      expect(el('h2').textContent).toContain('Confirma tu contraseña');
      expect([correo.value, correo.readOnly]).toEqual(['ana@gmail.com', true]);
      expect(boton().hidden).toBe(true);

      clave.value = 'mala';
      el<HTMLButtonElement>('button[type=submit]').click();
      await responder(403, { codigo: 'PASSWORD_INCORRECTA' });
      expect(el('[role=alert]').textContent).toContain('Contraseña incorrecta');
      expect(el('h2').textContent).toContain('Confirma tu contraseña');

      clave.value = 'clave-123';
      el<HTMLButtonElement>('button[type=submit]').click();
      expect((await responder(200, { accessToken: token() })).body).toEqual({ googleToken, crear: false, password: 'clave-123' });
      expect(destino).toHaveBeenCalledWith('/');
    });

    it('«Cancelar» vuelve a la entrada normal', async () => {
      await crear(undefined, ACTIVO);
      elegir();
      await responder(409, { codigo: 'CORREO_CON_CUENTA' });
      el<HTMLButtonElement>('.cancelar').click();
      await vista.whenStable();
      expect(el('h2').textContent).toContain('Entrar al panel');
      expect((el<HTMLInputElement>('#email') as HTMLInputElement).readOnly).toBe(false);
      await enviar(200, { accessToken: token() });
      expect(destino).toHaveBeenCalledWith('/');
    });

    it.each([
      [404, 'SIN_CUENTA', 'Pídela a administración'],
      [409, 'OTRA_CUENTA_GOOGLE', 'ya está unida a otra cuenta de Google'],
      [403, 'CORREO_SIN_VERIFICAR', 'no ha verificado ese correo'],
      [403, undefined, 'Tu cuenta está desactivada'],
      [429, undefined, 'Demasiados intentos'],
      [503, undefined, 'No se pudo conectar'],
    ])('con %i %s muestra «%s»', async (estado, codigo, mensaje) => {
      await crear(undefined, ACTIVO);
      elegir();
      await responder(estado, { codigo });
      expect(el('[role=alert]').textContent).toContain(mensaje);
      expect(destino).not.toHaveBeenCalled();
    });

    it('si el servidor rechaza el token, prepara otro intento con un nonce nuevo', async () => {
      await crear(undefined, ACTIVO);
      elegir();
      api.expectOne(GOOGLE).flush({}, { status: 401, statusText: 'x' });
      await vi.waitFor(() => api.expectOne(INICIO).flush({ ...ACTIVO, nonce: 'n2' }));
      await vi.waitFor(() => expect(gis.initialize.mock.calls.at(-1)![0].nonce).toBe('n2'));
      await vista.whenStable();
      expect(el('[role=alert]').textContent).toContain('No se pudo confirmar con Google');
    });
  });

  it('«Mostrar» enseña la contraseña, y «Ocultar» la vuelve a tapar', async () => {
    await crear();
    const [clave, boton] = [el<HTMLInputElement>('#password') as HTMLInputElement, el<HTMLButtonElement>('.mostrar')];
    expect(clave.type).toBe('password');
    boton.click();
    await vista.whenStable();
    expect(clave.type).toBe('text');
    expect(boton.textContent).toContain('Ocultar');
    expect(boton.getAttribute('aria-pressed')).toBe('true');
    boton.click();
    await vista.whenStable();
    expect(clave.type).toBe('password');
  });
});
