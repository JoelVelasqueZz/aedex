import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { LISTA_PARROQUIAS } from '../../testing/parroquias';
import { token } from '../../testing/pruebas';
import { Usuarios } from './usuarios';
import { Usuario } from './usuarios-api';

const URL_USUARIOS = 'http://127.0.0.1:8080/api/auth/users';
const usuario = (id: number, nombre: string, cambio: Partial<Usuario> = {}): Usuario => ({
  id, nombre, email: `${nombre.toLowerCase()}@test.ec`, rol: 'TECNICO', activo: true, creado_en: '2026-12-01T15:00:00Z', ...cambio,
});
const YO = usuario(1, 'Jefa', { rol: 'ADMIN' });
const ANA = usuario(4, 'Ana');
const LUIS = usuario(5, 'Luis', { rol: 'SUPERVISOR', activo: false });

describe('Usuarios (lista, solo ADMIN)', () => {
  let vista: ComponentFixture<Usuarios>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = (e: Element | null = el()) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const fila = (nombre: string) => [...el().querySelectorAll('tbody tr')].find((f) => texto(f).startsWith(nombre))!;
  const boton = (nombre: string, donde: Element = el()) => [...donde.querySelectorAll('button')].find((b) => texto(b) === nombre)!;
  const confirmacion = () => el().querySelector('[role=group]');
  const asentar = async () => {
    // 1 ms: lo que Angular programa durante un avance del reloj falso queda para el siguiente
    await vi.advanceTimersByTimeAsync(1);
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const poner = async (selector: string, valor: string, evento = 'change') => {
    const campo = el().querySelector<HTMLInputElement>(selector)!;
    campo.value = valor;
    campo.dispatchEvent(new Event(evento, { bubbles: true }));
    await asentar();
  };
  const listado = () => api.expectOne((r) => r.method === 'GET' && r.url === URL_USUARIOS);
  const responder = async (items = [YO, ANA, LUIS], total = items.length) => {
    const p = listado();
    p.flush({ items, pagina: 1, tamano: 25, total });
    await asentar();
    return Object.fromEntries(p.request.params.keys().map((k) => [k, p.request.params.get(k)]));
  };
  const cambio = async (id: number, cuerpo: object, estado = 200) => {
    const p = api.expectOne({ method: 'PATCH', url: `${URL_USUARIOS}/${id}` });
    p.flush(cuerpo, { status: estado, statusText: 'x' });
    await asentar();
    return p.request.body;
  };

  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Sesion).usar(token({ sub: '1' }));
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Usuarios);
    vista.autoDetectChanges();
    await asentar();
  });
  afterEach(() => {
    api.verify();
    TestBed.inject(Sesion).usar(null);
    vi.useRealTimers();
  });

  it('muestra nombre, correo, rol y estado del personal', async () => {
    expect(await responder()).toEqual({ pagina: '1', tamano: '25' });
    const celdas = (nombre: string) => [...fila(nombre).querySelectorAll('td')].slice(0, 4).map((c) => texto(c));
    expect(celdas('Ana')).toEqual(['Ana', 'ana@test.ec', 'Técnico de campo', 'Activa']);
    expect(celdas('Luis')).toEqual(['Luis', 'luis@test.ec', 'Supervisión', 'Desactivada']);
  });

  it('la fila propia va marcada y sin acciones', async () => {
    await responder();
    expect(texto(fila('Jefa'))).toContain('Tú');
    expect(fila('Jefa').querySelector('button')).toBeNull();
    expect(boton('Desactivar', fila('Ana'))).toBeTruthy();
    expect(boton('Activar', fila('Luis'))).toBeTruthy();
  });

  it('busca al dejar de escribir, con una sola petición y desde la primera página', async () => {
    await responder([ANA], 60);
    await pulsar(boton('Siguiente'));
    expect(await responder([ANA], 60)).toMatchObject({ pagina: '2' });
    await poner('#buscar', 'an', 'input');
    await vi.advanceTimersByTimeAsync(200);
    await poner('#buscar', 'ana', 'input');
    await vi.advanceTimersByTimeAsync(298);
    api.expectNone((r) => r.url === URL_USUARIOS);
    await vi.advanceTimersByTimeAsync(1);
    expect(await responder([ANA])).toEqual({ q: 'ana', pagina: '1', tamano: '25' });
  });

  it('filtra por rol y estado; la ciudadanía se pide aparte', async () => {
    await responder();
    await poner('#rol-filtro', 'SUPERVISOR');
    expect(await responder([LUIS])).toMatchObject({ rol: 'SUPERVISOR' });
    await poner('#estado', 'false');
    expect(await responder([LUIS])).toMatchObject({ rol: 'SUPERVISOR', activo: 'false' });
    await poner('#grupo', 'CIUDADANO');
    expect(await responder([usuario(9, 'Eva', { rol: 'CIUDADANO' })])).toMatchObject({ rol: 'CIUDADANO', activo: 'false' });
    expect(el().querySelector('#rol-filtro')).toBeNull();
    expect(boton('Cambiar rol', fila('Eva'))).toBeTruthy();
    expect(boton('Desactivar', fila('Eva'))).toBeTruthy();
  });

  describe('cambiar el rol de quien entra con Google', () => {
    const EVA = usuario(9, 'Eva', { rol: 'CIUDADANO', solo_google: true });
    const ASIGNACIONES = 'http://127.0.0.1:8080/api/asignaciones';
    const roles = () => [...el().querySelectorAll<HTMLOptionElement>('#rol-nuevo option')].map((o) => o.value);
    const casilla = (nombre: string) => [...el().querySelectorAll('label')].find((l) => texto(l) === nombre)!.querySelector('input')!;
    const abrir = async (u = EVA) => {
      await responder([u]);
      await pulsar(boton('Cambiar rol', fila(u.nombre)));
    };
    const parroquias = async (suyas: string[] = []) => {
      api.expectOne(ASIGNACIONES).flush(suyas.length ? [{ tecnico_id: 9, parroquias: suyas }] : []);
      await asentar();
      api.match((r) => r.url.endsWith('/api/parroquias')).forEach((p) => p.flush({ fuentes: {}, parroquias: LISTA_PARROQUIAS }));
      await asentar();
    };
    const guardarParroquias = async (estado = 200) => {
      const p = api.expectOne({ method: 'PUT', url: `${ASIGNACIONES}/9` });
      p.flush({ tecnico_id: 9, parroquias: p.request.body.parroquias }, { status: estado, statusText: 'x' });
      await asentar();
      return p.request.body;
    };

    it('la ciudadanía pasa a técnico o supervisión, nunca a administración', async () => {
      await abrir();
      expect(roles()).toEqual(['TECNICO', 'SUPERVISOR']);
      await parroquias();
      expect(texto(confirmacion())).toContain('Saldrá de su sesión');
      expect(texto(confirmacion())).toContain('reportes sin enviar');
      await poner('#rol-nuevo', 'SUPERVISOR');
      expect(el().querySelector('app-elegir-parroquias')).toBeNull();
      await pulsar(boton('Cambiar el rol'));
      expect(await cambio(9, { ...EVA, rol: 'SUPERVISOR', sesion_cortada: true })).toEqual({ rol: 'SUPERVISOR' });
      expect(texto(fila('Eva'))).toContain('Supervisión');
    });

    it('a técnico: guarda primero las parroquias y luego el rol', async () => {
      await abrir();
      await parroquias();
      await pulsar(casilla('El Retiro'));
      await pulsar(boton('Cambiar el rol'));
      api.expectNone({ method: 'PATCH', url: `${URL_USUARIOS}/9` });
      expect(await guardarParroquias()).toEqual({ parroquias: ['070154'] });
      expect(await cambio(9, { ...EVA, rol: 'TECNICO', sesion_cortada: true })).toEqual({ rol: 'TECNICO' });
      expect(texto(el().querySelector('[role=status].aviso'))).toContain('Eva ahora tiene el rol Técnico de campo');
    });

    it('sin elegir parroquias solo cambia el rol', async () => {
      await abrir();
      await parroquias();
      await pulsar(boton('Cambiar el rol'));
      await cambio(9, { ...EVA, rol: 'TECNICO', sesion_cortada: true });
    });

    it('las que ya tenía salen marcadas, y si no cambian no se vuelven a guardar', async () => {
      await abrir();
      await parroquias(['070154']);
      expect(casilla('El Retiro').checked).toBe(true);
      await pulsar(boton('Cambiar el rol'));
      await cambio(9, { ...EVA, rol: 'TECNICO', sesion_cortada: true });
    });

    it('si fallan las parroquias, el rol no cambia', async () => {
      await abrir();
      await parroquias();
      await pulsar(casilla('El Retiro'));
      await pulsar(boton('Cambiar el rol'));
      await guardarParroquias(503);
      expect(texto(el().querySelector('[role=alert]'))).toContain('No se guardaron sus parroquias, así que su rol no ha cambiado');
      expect(texto(fila('Eva'))).toContain('Ciudadanía');
      expect(casilla('El Retiro').checked).toBe(true);
    });

    it('si falla el rol, dice que las parroquias quedaron guardadas y se reintenta solo el rol', async () => {
      await abrir();
      await parroquias();
      await pulsar(casilla('El Retiro'));
      await pulsar(boton('Cambiar el rol'));
      await guardarParroquias();
      await cambio(9, {}, 503);
      expect(texto(el().querySelector('[role=alert]'))).toContain('Sus parroquias están guardadas, pero su rol no ha cambiado');
      await pulsar(boton('Cambiar el rol'));
      await cambio(9, { ...EVA, rol: 'TECNICO', sesion_cortada: true });
      expect(el().querySelector('[role=alert]')).toBeNull();
    });

    it('sin poder saber sus parroquias, el rol se cambia igual y se le asignan después', async () => {
      await abrir();
      api.expectOne(ASIGNACIONES).flush({}, { status: 503, statusText: 'x' });
      await asentar();
      expect(texto(confirmacion())).toContain('Podrás asignarle parroquias en Técnicos');
      await pulsar(boton('Cambiar el rol'));
      await cambio(9, { ...EVA, rol: 'TECNICO', sesion_cortada: true });
    });

    it('del equipo puede volver a ciudadanía, y no administrar', async () => {
      await abrir({ ...EVA, rol: 'TECNICO' });
      expect(roles()).toEqual(['SUPERVISOR', 'CIUDADANO']);
      await poner('#rol-nuevo', 'CIUDADANO');
      await pulsar(boton('Cambiar el rol'));
      expect(await cambio(9, { ...EVA, sesion_cortada: true })).toEqual({ rol: 'CIUDADANO' });
      expect(texto(el().querySelector('[role=status].aviso'))).toContain('Eva ahora tiene el rol Ciudadanía');
    });
  });

  it('una respuesta tardía no pisa la búsqueda nueva', async () => {
    const vieja = listado();
    await poner('#estado', 'true');
    await responder([ANA]);
    vieja.flush({ items: [LUIS], pagina: 1, tamano: 25, total: 1 });
    await asentar();
    expect(fila('Ana')).toBeTruthy();
    expect(fila('Luis')).toBeUndefined();
  });

  it('desactivar avisa de lo que hay sin enviar y pide confirmación', async () => {
    await responder();
    await pulsar(boton('Desactivar', fila('Ana')));
    expect(texto(confirmacion())).toContain('registros sin enviar en su teléfono');
    expect(texto(confirmacion())).toContain('7 días');
    await pulsar(boton('Cancelar'));
    expect(confirmacion()).toBeNull();
    api.expectNone({ method: 'PATCH', url: `${URL_USUARIOS}/4` });
    await pulsar(boton('Desactivar', fila('Ana')));
    await pulsar(boton('Sí, desactivar'));
    expect(await cambio(4, { ...ANA, activo: false, sesion_cortada: true })).toEqual({ activo: false });
    expect(texto(fila('Ana'))).toContain('Desactivada');
    expect(texto(el().querySelector('[role=status].aviso'))).toContain('Ana ya no puede entrar');
    expect(texto()).not.toContain('60 minutos');
  });

  it('activar no pide confirmación', async () => {
    await responder();
    await pulsar(boton('Activar', fila('Luis')));
    expect(await cambio(5, { ...LUIS, activo: true })).toEqual({ activo: true });
    expect(texto(fila('Luis'))).toContain('Activa');
  });

  it('cambia el rol, sin ofrecer el actual ni ciudadanía', async () => {
    await responder();
    await pulsar(boton('Cambiar rol', fila('Ana')));
    expect([...el().querySelectorAll<HTMLOptionElement>('#rol-nuevo option')].map((o) => o.value)).toEqual(['SUPERVISOR', 'ADMIN']);
    expect(texto(confirmacion())).toContain('instalaciones');
    await poner('#rol-nuevo', 'ADMIN');
    await pulsar(boton('Cambiar el rol'));
    expect(await cambio(4, { ...ANA, rol: 'ADMIN', sesion_cortada: true })).toEqual({ rol: 'ADMIN' });
    expect(texto(fila('Ana'))).toContain('Administración');
  });

  it('si la sesión no se pudo cortar, avisa de los 60 minutos y deja reintentar', async () => {
    await responder();
    await pulsar(boton('Desactivar', fila('Ana')));
    await pulsar(boton('Sí, desactivar'));
    await cambio(4, { ...ANA, activo: false, sesion_cortada: false });
    expect(texto()).toContain('hasta 60 minutos');
    await pulsar(boton('Reintentar el corte'));
    expect(await cambio(4, { ...ANA, activo: false, sesion_cortada: true })).toEqual({ activo: false });
    expect(texto()).not.toContain('hasta 60 minutos');
  });

  it('un rechazo muestra el motivo del servidor y no toca la fila', async () => {
    await responder();
    await pulsar(boton('Desactivar', fila('Ana')));
    await pulsar(boton('Sí, desactivar'));
    await cambio(4, { detail: 'No puedes desactivar tu propia cuenta' }, 409);
    expect(texto(el().querySelector('[role=alert]'))).toContain('No puedes desactivar tu propia cuenta');
    expect(texto(fila('Ana'))).toContain('Activa');
  });

  it('sin resultados lo dice, y un fallo se puede reintentar', async () => {
    listado().flush({}, { status: 503, statusText: 'x' });
    await asentar();
    await pulsar(boton('Reintentar'));
    await responder([]);
    expect(texto()).toContain('Nadie coincide');
  });

  it('crear a alguien desde el panel refresca la lista', async () => {
    await responder();
    await pulsar(boton('Nuevo usuario'));
    for (const [id, valor] of [['nombre', 'Eva'], ['email', 'eva@test.ec'], ['password', 'clave-123456']]) await poner(`#${id}`, valor, 'input');
    await pulsar(boton('Crear usuario'));
    api.expectOne({ method: 'POST', url: URL_USUARIOS }).flush({ id: 7 }, { status: 201, statusText: 'x' });
    await asentar();
    await responder([YO, usuario(7, 'Eva')]);
    expect(fila('Eva')).toBeTruthy();
    expect(texto(el().querySelector('[role=dialog]'))).toContain('Usuario creado: Eva');
  });
});
