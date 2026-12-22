import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { Sesion } from '../core/sesion';
import { estadoTrampa } from '../ruta/progreso';
import { tokenDePrueba } from '../testing/testing';
import { ApiInspecciones } from './api-inspecciones';
import { ColaInspecciones, Pendiente } from './cola';
import { estadoSync } from './estado-sync';
import { PendientesPage } from './pendientes.page';
import { ContenidoCola, Sincronizador } from './sincronizador';

const OBJETO = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const instalacion = (id = 'i1'): Omit<Pendiente, 'estado' | 'intentos'> => ({
  id, usuario: '7', nombre: 'Instalación de OV-0013', creado: Date.now(),
  datos: { id, objeto_id: OBJETO, firma: 'f', gps: { lat: -3.26, lng: -79.96, precision: 9 }, capturado_en: new Date().toISOString(), capturado_offline: true },
});

describe('instalación en la cola', () => {
  const enviar = vi.fn<(p: Pendiente) => Promise<void>>();
  const navigate = vi.fn(async () => true);
  let mensajes: string[];

  const abrir = async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      providers: [
        { provide: ApiInspecciones, useValue: { enviar } },
        { provide: Router, useValue: { navigate, navigateByUrl: navigate } },
        { provide: AlertController, useValue: { create: async (o: { message: string }) => (mensajes.push(o.message), { present: async () => undefined, onDidDismiss: async () => ({ role: 'destructive' }) }) } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    const sincronizador = TestBed.inject(Sincronizador);
    TestBed.tick();
    await sincronizador.enReposo();
    return { cola: TestBed.inject(ColaInspecciones), sincronizador };
  };
  const ver = async () => {
    const f = TestBed.createComponent(PendientesPage);
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    return f;
  };
  const boton = (raiz: HTMLElement, t: string) => [...raiz.querySelectorAll('button')].find((b) => b.textContent!.trim() === t);

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    mensajes = [];
    navigate.mockClear();
    enviar.mockReset().mockResolvedValue(undefined);
  });
  afterEach(() => TestBed.inject(Sincronizador).detener());

  it('sin red espera; tras cerrar y abrir la app sale una sola vez', async () => {
    enviar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    let { cola, sincronizador } = await abrir();
    await cola.agregar(instalacion());
    await sincronizador.sincronizar();
    sincronizador.detener();
    expect(sincronizador.pendientes()).toBe(1);

    enviar.mockReset().mockResolvedValue(undefined);
    ({ cola, sincronizador } = await abrir());
    await Promise.all([sincronizador.sincronizar(), sincronizador.sincronizar()]);
    await sincronizador.enReposo();
    expect(enviar.mock.calls.map(([p]) => p.id)).toEqual(['i1']);
    expect(await cola.listar()).toEqual([]);
    expect((await cola.enviadas('7')).map((e) => e.nombre)).toEqual(['Instalación de OV-0013']);
  });

  it.each([403, 409, 422])('un %i la deja rechazada con su motivo y no bloquea lo demás', async (status) => {
    enviar.mockRejectedValueOnce(new HttpErrorResponse({ status, error: { message: 'Ya está instalada desde el 20/12/2026' } }));
    const { cola, sincronizador } = await abrir();
    await cola.agregar(instalacion('i1'));
    await cola.agregar({ ...instalacion('i2'), creado: Date.now() + 1 });
    await sincronizador.sincronizar();
    expect(await cola.listar()).toMatchObject([{ id: 'i1', estado: 'rechazada', motivo: 'Ya está instalada desde el 20/12/2026' }]);
  });

  it('no cuenta como visitada: instalar no es leer', () => {
    const p: Pendiente = { ...instalacion(), estado: 'pendiente', intentos: 0 };
    expect(estadoTrampa(OBJETO, new Set(), [p])).toBe('PENDIENTE');
    expect(estadoTrampa(OBJETO, new Set(), [{ ...p, estado: 'rechazada' }])).toBe('PENDIENTE');
  });

  it('rechazada ofrece «Volver a medir», que conserva la firma y no la borra todavía', async () => {
    const { cola } = await abrir();
    await cola.guardar({ ...instalacion(), estado: 'rechazada', motivo: 'Precisión', intentos: 1 });
    const f = await ver();
    const raiz = f.nativeElement as HTMLElement;
    expect(boton(raiz, 'Corregir')).toBeUndefined();
    expect(raiz.textContent).not.toContain('sin fotos');
    boton(raiz, 'Volver a medir')!.click();
    await vi.waitFor(() => expect(navigate).toHaveBeenCalledWith(['/instalacion', OBJETO], { queryParams: { firma: 'f', nombre: 'OV-0013' } }));
    expect(await cola.listar()).toHaveLength(1);
  });

  it('descartarla no habla de una inspección ni de fotos', async () => {
    const { cola } = await abrir();
    await cola.guardar({ ...instalacion(), estado: 'rechazada', motivo: 'x', intentos: 1 });
    const f = await ver();
    boton(f.nativeElement, 'Descartar')!.click();
    await vi.waitFor(async () => expect(await cola.listar()).toEqual([]));
    expect(mensajes[0]).toContain('Instalación de OV-0013');
    expect(mensajes[0]).not.toMatch(/inspección|fotos/);
  });

  it('con instalaciones, los avisos dicen «registros» y no «inspecciones»', async () => {
    enviar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    const { cola, sincronizador } = await abrir();
    expect(TestBed.inject(ContenidoCola).conInstalaciones()).toBe(false);
    await cola.agregar(instalacion());
    await sincronizador.contar();
    expect(TestBed.inject(ContenidoCola).conInstalaciones()).toBe(true);
    const base = { conectado: false, esperaWifi: false, enviando: false, rechazadas: 0, fallo: null, ultimoEnvio: null, ahora: 0, conInstalaciones: true };
    expect(estadoSync({ ...base, pendientes: 1 })!.texto).toBe('Sin señal. 1 registro guardado en el teléfono.');
    expect(estadoSync({ ...base, pendientes: 2 })!.texto).toBe('Sin señal. 2 registros guardados en el teléfono.');
  });
});
