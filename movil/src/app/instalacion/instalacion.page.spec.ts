import 'fake-indexeddb/auto';
import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones, DatosInstalacion } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { tokenDePrueba } from '../testing/testing';
import { ApiInstalacion } from './api-instalacion';
import { InstalacionPage } from './instalacion.page';
import { GpsMedido, MedidorGps } from './medidor';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const gps = (precision: number): GpsMedido => ({ lat: -3.26, lng: -79.96, precision });

describe('pantalla Instalar', () => {
  const medir = vi.fn();
  const reubicar = vi.fn();
  const sincronizar = vi.fn(async () => undefined);
  let respuesta: string;
  let mensajes: string[];
  let ir: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    medir.mockReset().mockResolvedValue(gps(9));
    reubicar.mockReset().mockResolvedValue({ nombre: 'OV-0013' });
    sincronizar.mockClear();
    respuesta = 'confirm';
    mensajes = [];
  });

  async function abrir({ rol = 'TECNICO', red = true, firma = 'abc', trampa = undefined as unknown } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: MedidorGps, useValue: { medir } },
        { provide: ApiInstalacion, useValue: { reubicar } },
        { provide: Trampas, useValue: { buscar: async () => trampa } },
        { provide: Sincronizador, useValue: { pendientes: () => 0, rechazadas: () => 0, ultimoEnvio: () => null, enviando: () => false, fallo: () => null, sincronizar } },
        { provide: AlertController, useValue: { create: async (o: { message: string }) => (mensajes.push(o.message), { present: async () => undefined, onDidDismiss: async () => ({ role: respuesta }) }) } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba(rol, '7'));
    TestBed.inject(Red).leerRed = async () => ({ connected: red, connectionType: red ? 'wifi' : 'none' });
    ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true) as never;
    const f = TestBed.createComponent(InstalacionPage);
    f.componentRef.setInput('objetoId', ID);
    f.componentRef.setInput('firma', firma);
    f.componentRef.setInput('nombre', 'OV-0013');
    await f.componentInstance.ionViewWillEnter();
    await f.whenStable();
    const texto = () => (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    const principal = () => (f.nativeElement as HTMLElement).querySelector('ion-footer ion-button.vt-principal') as HTMLElement & { disabled: boolean };
    return { f, p: f.componentInstance, texto, principal, cola: TestBed.inject(ColaInspecciones) };
  }

  it('guarda la mejor lectura en la cola y no crea ninguna inspección', async () => {
    const { p, texto, principal, cola } = await abrir({ red: false });
    expect(texto()).toContain('9 m');
    expect(principal().disabled).toBe(false);
    await p.guardar();
    const [uno, ...mas] = await cola.listar();
    expect(mas).toEqual([]);
    expect(uno).toMatchObject({ usuario: '7', nombre: 'Instalación de OV-0013', estado: 'pendiente' });
    const datos = uno.datos as DatosInstalacion;
    expect(datos).toMatchObject({ id: uno.id, objeto_id: ID, firma: 'abc', gps: gps(9), capturado_offline: true });
    expect(datos).not.toHaveProperty('formulario');
    expect(datos.capturado_en).toMatch(/Z$/);
    expect(sincronizar).toHaveBeenCalledOnce();
    expect(ir).toHaveBeenCalledWith('/ruta', { replaceUrl: true });
  });

  it('si no llega al límite dice los metros, bloquea el botón y no guarda', async () => {
    medir.mockResolvedValue(gps(22));
    const { p, texto, principal, cola } = await abrir();
    expect(texto()).toContain('La mejor lectura fue de 22 m y se necesitan 15 m o menos. Sal a cielo abierto y vuelve a medir.');
    expect(principal().disabled).toBe(true);
    await p.guardar();
    expect(await cola.listar()).toEqual([]);
    expect(mensajes).toEqual([]);
  });

  it('usa el último límite recibido, también sin red', async () => {
    localStorage.setItem('CapacitorStorage.precision-max-m', '8');
    const { principal, texto } = await abrir({ red: false });
    expect(medir.mock.calls[0][0].limite).toBe(8);
    expect(texto()).toContain('se necesitan 8 m o menos');
    expect(principal().disabled).toBe(true);
  });

  it('cancelar la confirmación no guarda', async () => {
    respuesta = 'cancel';
    const { p, cola } = await abrir();
    await p.guardar();
    expect(mensajes[0]).toContain('OV-0013');
    expect(await cola.listar()).toEqual([]);
    expect(ir).not.toHaveBeenCalled();
  });

  it('volver a medir una rechazada la reemplaza en vez de duplicarla', async () => {
    const { p, cola } = await abrir();
    const vieja = { usuario: '7', nombre: 'Instalación de OV-0013', creado: 1, intentos: 1, estado: 'rechazada' as const };
    const datos: DatosInstalacion = { id: 'v', objeto_id: ID, firma: 'abc', gps: gps(30), capturado_en: 'x', capturado_offline: true };
    await cola.guardar({ ...vieja, id: 'v', datos });
    await cola.guardar({ ...vieja, id: 'otra', datos: { ...datos, id: 'otra', objeto_id: 'otro' } });
    await p.guardar();
    const ids = (await cola.listar()).map((x) => x.id);
    expect(ids).toHaveLength(2);
    expect(ids).toContain('otra');
    expect(ids).not.toContain('v');
  });

  it('sin la firma del QR no mide ni deja guardar', async () => {
    const { principal, texto } = await abrir({ firma: '' });
    expect(medir).not.toHaveBeenCalled();
    expect(texto()).toContain('Escanea el código QR');
    expect(principal().disabled).toBe(true);
  });

  it('con la ubicación bloqueada explica cómo permitirla', async () => {
    medir.mockRejectedValue({ code: 'OS-PLUG-GLOC-0003', message: 'Location permission request was denied.' });
    const { texto } = await abrir();
    expect(texto()).toContain('La ubicación está bloqueada');
  });

  it.each(['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017'])('con la ubicación del teléfono apagada (%s) lo dice en español', async (code) => {
    medir.mockRejectedValue({ code, message: 'Location services are not enabled.' });
    const { texto } = await abrir();
    expect(texto()).toContain('la ubicación del teléfono está apagada; enciéndela y vuelve a medir');
    expect(texto()).not.toContain('Location services');
  });

  it('una precisión enorme sugiere revisar la «ubicación precisa»', async () => {
    medir.mockResolvedValue(gps(2000));
    expect((await abrir()).texto()).toContain('ubicación precisa');
  });

  describe('reubicar (supervisión)', () => {
    const trampa = { objeto_id: ID, nombre: 'OV-0013', ubicacion: { type: 'Point', coordinates: [-79.96, -3.2609] } };

    it('muestra a cuántos metros está del lugar anterior y va directo al servidor, no a la cola', async () => {
      const { p, f, texto, cola } = await abrir({ rol: 'SUPERVISOR', trampa });
      expect(texto()).toContain('100 m del lugar anterior');
      await p.guardar();
      await f.whenStable();
      expect(reubicar).toHaveBeenCalledOnce();
      expect(reubicar.mock.calls[0][0]).toMatchObject({ objeto_id: ID, firma: 'abc', gps: gps(9), capturado_offline: false });
      expect(await cola.listar()).toEqual([]);
      expect(texto()).toContain('Nueva ubicación guardada');
    });

    it('sin conexión no se puede', async () => {
      const { p, f, texto } = await abrir({ rol: 'ADMIN', red: false, trampa });
      await p.guardar();
      await f.whenStable();
      expect(texto()).toContain('Para reubicar hace falta conexión');
      expect(reubicar).not.toHaveBeenCalled();
    });

    it('si se corta la respuesta, reintentar repite el mismo id; medir otra vez usa uno nuevo', async () => {
      reubicar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      const { p, f, texto } = await abrir({ rol: 'SUPERVISOR', trampa });
      await p.guardar();
      await f.whenStable();
      expect(texto()).toContain('No hay conexión con el servidor');
      reubicar.mockRejectedValueOnce(new HttpErrorResponse({ status: 0 }));
      await p.guardar();
      await p.medir();
      await p.guardar();
      const ids = reubicar.mock.calls.map(([d]) => d.id);
      expect(ids[1]).toBe(ids[0]);
      expect(ids[2]).not.toBe(ids[0]);
    });
  });
});
