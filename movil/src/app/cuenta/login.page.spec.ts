import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones, Pendiente } from '../cola/cola';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { LoginPage } from './login.page';

describe('login', () => {
  const pendiente = (id: string): Omit<Pendiente, 'estado' | 'intentos'> => ({
    id, usuario: '7', nombre: 'Instalación', creado: 1,
    datos: { id, objeto_id: 'o', firma: 'f', gps: { lat: 0, lng: 0, precision: 1 }, capturado_en: '2026-12-20T15:00:00Z', capturado_offline: true },
  });
  const montar = async () => {
    const vista = TestBed.createComponent(LoginPage);
    await vista.whenStable();
    return { vista, texto: () => (vista.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ') };
  };
  const entrar = async ({ vista }: Awaited<ReturnType<typeof montar>>, estado: number, cuerpo: object) => {
    Object.assign(vista.componentInstance, { email: 't@test.ec', password: 'x' });
    const hecho = vista.componentInstance.entrar();
    TestBed.inject(HttpTestingController).expectOne('/api/auth/login').flush(cuerpo, { status: estado, statusText: 'x' });
    await hecho;
    await vista.whenStable();
  };

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  it.each([[1, 'Hay 1 registro sin enviar guardado en este teléfono'], [3, 'Hay 3 registros sin enviar guardados en este teléfono']])(
    'desactivada con %i sin enviar: lo cuenta, pide no desinstalar y no toca la cola',
    async (n, mensaje) => {
      const cola = TestBed.inject(ColaInspecciones);
      for (let i = 0; i < n; i++) await cola.agregar(pendiente(`p${i}`));
      const m = await montar();
      await entrar(m, 403, { detail: 'Tu cuenta está desactivada' });
      expect(m.texto()).toContain('Tu cuenta está desactivada');
      expect(m.texto()).toContain(mensaje);
      expect(m.texto()).toContain('No desinstales la app ni borres sus datos');
      expect(await cola.listar()).toHaveLength(n);
    },
  );

  it('desactivada sin nada guardado no habla de registros', async () => {
    const m = await montar();
    await entrar(m, 403, { detail: 'Tu cuenta está desactivada' });
    expect(m.texto()).toContain('Habla con administración');
    expect(m.texto()).not.toMatch(/registro|desinstales/);
  });

  it('una contraseña incorrecta sigue diciendo lo de siempre', async () => {
    const m = await montar();
    await entrar(m, 401, {});
    expect(m.texto()).toContain('Correo o contraseña incorrectos');
    expect(m.texto()).not.toContain('desactivada');
  });

  it('tras un corte dice que la cuenta cambió; al entrar se olvida', async () => {
    const sesion = TestBed.inject(Sesion);
    sesion.expirada.set(true);
    sesion.cambiada.set(true);
    const m = await montar();
    expect(m.texto()).toContain('Tu cuenta cambió');
    expect(m.texto()).toContain('sigue guardado en este teléfono');
    expect(m.texto()).not.toContain('Tu sesión terminó');
    await entrar(m, 200, { accessToken: tokenDePrueba() });
    expect([sesion.expirada(), sesion.cambiada()]).toEqual([false, false]);
  });
});
