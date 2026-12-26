import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { token } from '../../testing/pruebas';
import { Usuarios } from './usuarios';
import { Usuario } from './usuarios-api';

const URL = 'http://127.0.0.1:8080/api/auth/users';
const usuario = (id: number, nombre: string, rol: Usuario['rol']): Usuario => ({
  id, nombre, email: `${nombre.toLowerCase()}@test.ec`, rol, activo: true, creado_en: '2026-12-01T15:00:00Z',
});
const ITEMS = [usuario(1, 'Jefa', 'ADMIN'), usuario(4, 'Ana', 'TECNICO'), usuario(5, 'Luis', 'SUPERVISOR'), usuario(6, 'Marta', 'ADMIN')];

describe('Usuarios: restablecer la verificación en dos pasos', () => {
  let vista: ComponentFixture<Usuarios>;
  let api: HttpTestingController;
  const el = () => vista.nativeElement as HTMLElement;
  const texto = (e: Element | null = el()) => e?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
  const fila = (nombre: string) => [...el().querySelectorAll('tbody tr')].find((f) => texto(f).startsWith(nombre))!;
  const boton = (nombre: string, donde: Element = el()) => [...donde.querySelectorAll('button')].find((b) => texto(b) === nombre)!;
  const caja = () => el().querySelector('[role=group]');
  const asentar = async () => {
    await new Promise((listo) => setTimeout(listo));
    await vista.whenStable();
  };
  const pulsar = async (b: HTMLElement) => {
    b.click();
    await asentar();
  };
  const responder = async (metodo: 'GET' | 'DELETE', cuerpo: object, id = 5, estado = 200) => {
    api.expectOne({ method: metodo, url: `${URL}/${id}/segundo-factor` }).flush(cuerpo, { status: estado, statusText: 'x' });
    await asentar();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    TestBed.inject(Sesion).usar(token({ sub: '1' }));
    api = TestBed.inject(HttpTestingController);
    vista = TestBed.createComponent(Usuarios);
    await new Promise((listo) => setTimeout(listo));
    api.expectOne((r) => r.url === URL).flush({ items: ITEMS, pagina: 1, tamano: 25, total: ITEMS.length });
    await asentar();
  });
  afterEach(() => {
    api.verify();
    TestBed.inject(Sesion).usar(null);
  });

  it('solo se ofrece para supervisión y administración, nunca en la propia fila', () => {
    expect(boton('Dos pasos', fila('Luis'))).toBeTruthy();
    expect(boton('Dos pasos', fila('Marta'))).toBeTruthy();
    expect(boton('Dos pasos', fila('Ana'))).toBeUndefined();
    expect(boton('Dos pasos', fila('Jefa'))).toBeUndefined();
  });

  it('pide confirmación, avisa de que cierra sus sesiones y restablece', async () => {
    await pulsar(boton('Dos pasos', fila('Luis')));
    await responder('GET', { activo: true, desde: '2026-12-20T15:00:00Z' });
    expect(texto(caja())).toContain('cierra sus sesiones');
    await pulsar(boton('Sí, restablecer'));
    await responder('DELETE', { activo: false, sesion_cortada: true });
    expect(caja()).toBeNull();
    expect(texto(el().querySelector('[role=status].aviso'))).toContain('Luis');
    expect(texto()).not.toContain('60 minutos');
  });

  it('si no la tiene activada, lo dice y no ofrece restablecer', async () => {
    await pulsar(boton('Dos pasos', fila('Luis')));
    await responder('GET', { activo: false });
    expect(texto(caja())).toContain('no la tiene activada');
    expect(boton('Sí, restablecer')).toBeUndefined();
    await pulsar(boton('Cerrar'));
    expect(caja()).toBeNull();
  });

  it('si la sesión no se pudo cerrar, avisa y deja reintentar', async () => {
    await pulsar(boton('Dos pasos', fila('Luis')));
    await responder('GET', { activo: true });
    await pulsar(boton('Sí, restablecer'));
    await responder('DELETE', { activo: false, sesion_cortada: false });
    expect(texto()).toContain('hasta 60 minutos');
    await pulsar(boton('Reintentar el corte'));
    await responder('DELETE', { activo: false, sesion_cortada: true });
    expect(texto()).not.toContain('hasta 60 minutos');
  });

  it('un rechazo muestra el motivo del servidor', async () => {
    await pulsar(boton('Dos pasos', fila('Luis')));
    await responder('GET', { activo: true });
    await pulsar(boton('Sí, restablecer'));
    await responder('DELETE', { detail: 'Tu cuenta ya no puede administrar usuarios' }, 5, 403);
    expect(texto(el().querySelector('[role=alert]'))).toContain('ya no puede administrar usuarios');
  });
});
