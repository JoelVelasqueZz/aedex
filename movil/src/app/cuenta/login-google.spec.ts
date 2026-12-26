import 'fake-indexeddb/auto';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { Ajustes } from '../core/ajustes';
import { CARGAR_GOOGLE, GOOGLE_NATIVO } from '../core/google';
import { sesionInterceptor } from '../core/interceptor';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { LoginPage } from './login.page';

const INICIO = '/api/auth/google/inicio';
const GOOGLE = '/api/auth/google';
const ACTIVO = { activo: true, clientId: 'cliente', nonce: 'n1' };
const googleToken = `x.${btoa(JSON.stringify({ email: 'ana@gmail.com' }))}.y`;

describe('entrar con Google en la app', () => {
  let http: HttpTestingController;
  let gis: { initialize: ReturnType<typeof vi.fn>; renderButton: ReturnType<typeof vi.fn> };
  let cargar: ReturnType<typeof vi.fn>;
  let nativo: { disponible: boolean; elegir: ReturnType<typeof vi.fn>; olvidar: ReturnType<typeof vi.fn> };

  const montar = async (inicio: object = ACTIVO) => {
    const vista = TestBed.createComponent(LoginPage);
    await vista.whenStable();
    vista.componentInstance.ionViewWillEnter();
    http.expectOne(INICIO).flush(inicio);
    const html = vista.nativeElement as HTMLElement;
    const texto = () => html.textContent!.replace(/\s+/g, ' ');
    if ('nonce' in inicio) await vi.waitFor(() => expect(texto()).toMatch(/Botón de Google|Continuar con Google/));
    await vista.whenStable();
    const boton = (t: string) => [...html.querySelectorAll('button')].find((b) => b.textContent!.trim() === t)!;
    const responder = async (estado: number, cuerpo: object) => {
      let p!: ReturnType<HttpTestingController['expectOne']>;
      await vi.waitFor(() => void (p = http.expectOne(GOOGLE)));
      p.flush(cuerpo, { status: estado, statusText: 'x' });
      await vi.waitFor(() => expect(vista.componentInstance.enviando()).toBe(false));
      await vista.whenStable();
      return p.request;
    };
    return { vista, html, texto, boton, responder };
  };
  const elegir = () => gis.initialize.mock.calls.at(-1)![0].callback({ credential: googleToken });

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    gis = { initialize: vi.fn(), renderButton: vi.fn((sitio: HTMLElement) => sitio.append('Botón de Google')) };
    cargar = vi.fn(async () => gis);
    nativo = { disponible: false, elegir: vi.fn(), olvidar: vi.fn(async () => undefined) };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(withInterceptors([sesionInterceptor])), provideHttpClientTesting(),
        { provide: CARGAR_GOOGLE, useValue: cargar }, { provide: GOOGLE_NATIVO, useValue: nativo },
      ],
    });
    http = TestBed.inject(HttpTestingController);
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([[false], [true]])('sin credenciales no hay botón ni se descarga nada de Google (Android: %s)', async (android) => {
    nativo.disponible = android;
    const { texto } = await montar({ activo: false });
    expect(cargar).not.toHaveBeenCalled();
    expect(texto()).not.toContain('Google');
    expect(texto()).toContain('Entrar');
  });

  it('el botón va rectangular, con el ancho del hueco (400 como máximo), y se redibuja al cambiar de tema o de ancho sin volver a conectar', async () => {
    let avisar = () => {};
    vi.stubGlobal('ResizeObserver', class { constructor(f: () => void) { avisar = f; } observe() {} disconnect() {} });
    try {
      const ultimo = () => gis.renderButton.mock.calls.at(-1)![1];
      const ajustes = TestBed.inject(Ajustes);
      await ajustes.poner('apariencia', 'claro');
      const m = await montar();
      const hueco = m.html.querySelector('app-boton-google')!;
      const medir = async (px: number, ancho: number) => {
        Object.defineProperty(hueco, 'clientWidth', { value: px, configurable: true });
        avisar();
        await vi.waitFor(() => expect(ultimo().width).toBe(ancho));
      };
      await medir(327, 327);
      expect(ultimo()).toMatchObject({ shape: 'rectangular', logo_alignment: 'center', theme: 'outline' });
      expect(hueco.querySelector('.oscuro')).toBeNull();
      await medir(700, 400);
      await medir(292, 292);
      await ajustes.poner('apariencia', 'oscuro');
      await m.vista.whenStable();
      expect(ultimo()).toMatchObject({ shape: 'rectangular', theme: 'filled_black', width: 290 }); // más 1 px de borde por lado
      expect(hueco.querySelector('.oscuro')).not.toBeNull();
      expect(gis.initialize).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('una cuenta conocida entra sin más', async () => {
    const m = await montar();
    expect(gis.initialize.mock.calls[0][0]).toMatchObject({ client_id: 'cliente', nonce: 'n1' });
    elegir();
    expect((await m.responder(200, { accessToken: tokenDePrueba('CIUDADANO') })).body).toEqual({ googleToken, crear: false });
    expect(TestBed.inject(Sesion).usuario()?.rol).toBe('CIUDADANO');
    expect(TestBed.inject(Router).navigateByUrl).toHaveBeenCalledWith('/', { replaceUrl: true });
  });

  it('sin cuenta pregunta antes de crearla, con el aviso de privacidad a la vista', async () => {
    const m = await montar();
    elegir();
    await m.responder(404, { codigo: 'SIN_CUENTA' });
    expect(m.texto()).toContain('No hay una cuenta de AEDEX con ana@gmail.com. ¿Crear una de ciudadanía?');
    expect(m.html.querySelector('form a[href="/privacidad"]')).not.toBeNull();
    http.expectNone(GOOGLE);
    m.boton('Crear cuenta').click();
    expect((await m.responder(200, { accessToken: tokenDePrueba('CIUDADANO') })).body).toEqual({ googleToken, crear: true });
  });

  it('al cancelar no se crea nada y vuelve la entrada de siempre', async () => {
    const m = await montar();
    elegir();
    await m.responder(404, { codigo: 'SIN_CUENTA' });
    m.boton('Cancelar').click();
    await m.vista.whenStable();
    http.expectNone(GOOGLE);
    expect(m.boton('Entrar')).toBeTruthy();
    expect(TestBed.inject(Sesion).usuario()).toBeNull();
  });

  it('un correo con cuenta pide su contraseña una vez y los une', async () => {
    const m = await montar();
    elegir();
    await m.responder(409, { codigo: 'CORREO_CON_CUENTA' });
    expect(m.texto()).toContain('ana@gmail.com ya tiene una cuenta');
    const escribir = async (v: string) => {
      const campo = m.html.querySelector<HTMLInputElement>('input[type=password]')!;
      campo.value = v;
      campo.dispatchEvent(new Event('input'));
      await m.vista.whenStable();
      m.boton('Unir y entrar').click();
    };
    await escribir('mala');
    await m.responder(403, { codigo: 'PASSWORD_INCORRECTA' });
    expect(m.texto()).toContain('Contraseña incorrecta');
    expect(m.texto()).not.toContain('desactivada');
    await escribir('Clave-123');
    expect((await m.responder(200, { accessToken: tokenDePrueba('TECNICO') })).body).toEqual({ googleToken, crear: false, password: 'Clave-123' });
    expect(TestBed.inject(Sesion).usuario()?.rol).toBe('TECNICO');
  });

  it('una cuenta desactivada lo dice como siempre', async () => {
    const m = await montar();
    elegir();
    await m.responder(403, { detail: 'Tu cuenta está desactivada' });
    expect(m.texto()).toContain('Tu cuenta está desactivada');
    expect(m.texto()).toContain('Habla con administración');
  });

  it('si el servidor rechaza el token prepara otro intento, sin dar la sesión por terminada', async () => {
    const m = await montar();
    elegir();
    await m.responder(401, {});
    await vi.waitFor(() => http.expectOne(INICIO).flush({ ...ACTIVO, nonce: 'n2' }));
    await vi.waitFor(() => expect(gis.initialize.mock.calls.at(-1)![0].nonce).toBe('n2'));
    expect(m.texto()).toContain('No se pudo confirmar con Google');
    expect(TestBed.inject(Sesion).expirada()).toBe(false);
  });

  describe('en Android', () => {
    beforeEach(() => (nativo.disponible = true));
    const tocar = async (m: Awaited<ReturnType<typeof montar>>) => {
      m.boton('Continuar con Google').click();
      await vi.waitFor(() => http.expectOne(INICIO).flush({ ...ACTIVO, nonce: 'n9' }));
    };

    it('usa el selector del teléfono con un nonce recién pedido, sin el script de Google', async () => {
      nativo.elegir.mockResolvedValue(googleToken);
      const m = await montar();
      await tocar(m);
      expect((await m.responder(200, { accessToken: tokenDePrueba('CIUDADANO') })).body).toEqual({ googleToken, crear: false });
      expect(nativo.elegir).toHaveBeenCalledWith('cliente', 'n9');
      expect(cargar).not.toHaveBeenCalled();
    });

    it('cancelar no es un error; no tener cuentas en el teléfono se explica', async () => {
      const m = await montar();
      nativo.elegir.mockResolvedValueOnce(null);
      await tocar(m);
      await vi.waitFor(() => expect(m.boton('Continuar con Google').disabled).toBe(false));
      expect(m.vista.componentInstance.error()).toBe('');
      nativo.elegir.mockRejectedValueOnce(new Error('No hay ninguna cuenta de Google en este teléfono.'));
      await tocar(m);
      await vi.waitFor(() => expect(m.vista.componentInstance.error()).toContain('No hay ninguna cuenta de Google'));
      http.expectNone(GOOGLE);
    });

    it('al cerrar sesión el teléfono olvida la cuenta de Google elegida', async () => {
      await TestBed.inject(Sesion).salir();
      expect(nativo.olvidar).toHaveBeenCalledTimes(1);
    });
  });
});
