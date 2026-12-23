import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Sincronizador } from '../cola/sincronizador';
import { Demo } from '../core/demo/demo';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Trampas } from '../core/trampas';
import { ApiInstalacion } from '../instalacion/api-instalacion';
import { tokenDePrueba } from '../testing/testing';
import { CANALES_LECTURA } from './canales';
import { EscanearPage } from './escanear.page';

const ID = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const URL_QR = `https://vt.ec/${ID}?s=abc`;
const objeto = { id: ID, nombre: 'OV-0013', tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z1', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] } };
const sinInstalar = { ...objeto, estado: 'SIN_INSTALAR', zona_id: null, ubicacion: null };

describe('escáner: qué hace con la etiqueta leída', () => {
  const verificar = vi.fn();
  const recordar = vi.fn(async () => undefined);
  let enCola: unknown[];
  let conocida: unknown;
  let respuesta: string;
  let preguntas: { header?: string; message: string; buttons: { text: string; role: string }[] }[];
  let ir: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    localStorage.clear();
    verificar.mockReset();
    recordar.mockClear();
    enCola = [];
    conocida = undefined;
    respuesta = 'cancel';
    preguntas = [];
  });

  async function escanear({ rol = 'TECNICO', red = true, demo = false } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CANALES_LECTURA, useValue: { canal: 'NFC', titulo: 'x', disponible: async () => false }, multi: true },
        { provide: Trampas, useValue: { buscar: async () => conocida, recordar } },
        { provide: ApiInstalacion, useValue: { verificar } },
        { provide: Sincronizador, useValue: { propias: async () => enCola } },
        { provide: AlertController, useValue: { create: async (o: (typeof preguntas)[number]) => (preguntas.push(o), { present: async () => undefined, onDidDismiss: async () => ({ role: respuesta }) }) } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba(rol, '7'));
    TestBed.inject(Demo).datos.set(demo);
    TestBed.inject(Red).leerRed = async () => ({ connected: red, connectionType: red ? 'wifi' : 'none' });
    ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    const f = TestBed.createComponent(EscanearPage);
    await f.componentInstance.ionViewWillEnter();
    f.componentInstance.url = URL_QR;
    await f.componentInstance.usarUrl();
    await f.whenStable();
    return { p: f.componentInstance, texto: (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' '), raiz: f.nativeElement as HTMLElement };
  }
  const aInspeccion = [['/inspeccion', ID], { queryParams: { canal: 'QR', firma: 'abc' } }];
  const aInstalar = (nombre?: string) => [['/instalacion', ID], { queryParams: { firma: 'abc', nombre } }];

  it('la que ya está en la ruta abre la inspección sin preguntar al servidor', async () => {
    conocida = { objeto_id: ID };
    await escanear({ red: false });
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInspeccion);
    expect(verificar).not.toHaveBeenCalled();
  });

  it('con red y sin instalar, el técnico pasa a instalarla', async () => {
    verificar.mockResolvedValue({ valida: true, objeto: sinInstalar });
    await escanear();
    expect(verificar).toHaveBeenCalledExactlyOnceWith(ID, 'abc');
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInstalar('OV-0013'));
    expect(recordar).not.toHaveBeenCalled();
  });

  it.each(['SUPERVISOR', 'ADMIN'])('sin instalar, %s solo recibe la explicación', async (rol) => {
    verificar.mockResolvedValue({ valida: true, objeto: sinInstalar });
    const { texto } = await escanear({ rol });
    expect(texto).toContain('OV-0013 está sin instalar');
    expect(ir).not.toHaveBeenCalled();
  });

  it('con red y ya instalada, la guarda en la ruta y abre la inspección', async () => {
    verificar.mockResolvedValue({ valida: true, objeto });
    await escanear();
    expect(recordar).toHaveBeenCalledExactlyOnceWith(objeto);
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInspeccion);
  });

  it('no válida, retirada o fuera de servicio: lo dice y no abre nada', async () => {
    verificar.mockResolvedValue({ valida: false, objeto: null });
    expect((await escanear()).texto).toContain('Etiqueta no válida o retirada');
    expect(ir).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    verificar.mockResolvedValue({ valida: true, objeto: { ...objeto, estado: 'INACTIVO' } });
    expect((await escanear()).texto).toContain('fuera de servicio');
    expect(ir).not.toHaveBeenCalled();
  });

  it('sin red pregunta si la acaba de colocar, y con «sí» la instala', async () => {
    respuesta = 'instalar';
    await escanear({ red: false });
    expect(verificar).not.toHaveBeenCalled();
    expect(preguntas[0].message).toContain('¿La acabas de colocar aquí?');
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInstalar());
  });

  it('sin red, si ya estaba colocada se puede inspeccionar como antes; cancelar no hace nada', async () => {
    respuesta = 'inspeccionar';
    await escanear({ red: false });
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInspeccion);
    TestBed.resetTestingModule();
    respuesta = 'cancel';
    await escanear({ red: false });
    expect(ir).not.toHaveBeenCalled();
  });

  it('sin red, supervisión no puede instalar: abre la ficha sin preguntar', async () => {
    await escanear({ rol: 'SUPERVISOR', red: false });
    expect(preguntas).toEqual([]);
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInspeccion);
  });

  it('dice tener red pero el servidor no contesta: se trata como sin red', async () => {
    verificar.mockRejectedValue(new HttpErrorResponse({ status: 0 }));
    await escanear();
    expect(preguntas).toHaveLength(1);
  });

  it('un error del servidor se muestra, no se confunde con falta de red', async () => {
    verificar.mockRejectedValue(new HttpErrorResponse({ status: 400, error: { message: 'Firma ilegible' } }));
    const { texto } = await escanear();
    expect(texto).toContain('Firma ilegible');
    expect(preguntas).toEqual([]);
    expect(ir).not.toHaveBeenCalled();
  });

  it('si su instalación espera en la cola, lo dice y no abre la inspección', async () => {
    enCola = [{ estado: 'pendiente', datos: { objeto_id: ID, capturado_en: 'x' } }];
    const { texto } = await escanear();
    expect(texto).toContain('Falta enviar la instalación');
    expect(verificar).not.toHaveBeenCalled();
    expect(ir).not.toHaveBeenCalled();
    TestBed.resetTestingModule();
    enCola = [{ estado: 'rechazada', datos: { objeto_id: ID, capturado_en: 'x' } }];
    expect((await escanear()).texto).toContain('fue rechazada');
  });

  it('con datos de demostración no se instala nada real', async () => {
    verificar.mockResolvedValue({ valida: true, objeto: sinInstalar });
    const { texto } = await escanear({ demo: true });
    expect(texto).toContain('datos de demostración');
    expect(ir).not.toHaveBeenCalled();
  });

  it('Volver lleva a supervisión a «Más» y al técnico a «Hoy»', async () => {
    conocida = { objeto_id: ID };
    expect((await escanear({ rol: 'SUPERVISOR' })).p.volver()).toBe('/ajustes');
    TestBed.resetTestingModule();
    expect((await escanear()).p.volver()).toBe('/ruta');
  });

  it('al leer confirma con «Código leído» sin retrasar lo que sigue, y no lo deja puesto si no hay pantalla que abrir', async () => {
    verificar.mockResolvedValue({ valida: true, objeto });
    const f = TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CANALES_LECTURA, useValue: { canal: 'QR', titulo: 'Escanear código QR', disponible: async () => true, leer: async () => ({ objetoId: ID, firma: 'abc', canal: 'QR' }) }, multi: true },
        { provide: Trampas, useValue: { buscar: async () => conocida, recordar } },
        { provide: ApiInstalacion, useValue: { verificar } },
        { provide: Sincronizador, useValue: { propias: async () => enCola } },
        { provide: AlertController, useValue: {} },
      ],
    }).createComponent(EscanearPage);
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '7'));
    TestBed.inject(Red).leerRed = async () => ({ connected: true, connectionType: 'wifi' });
    ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true) as never;
    const p = f.componentInstance;
    await p.ionViewWillEnter();
    conocida = { objeto_id: ID };
    await p.leer(p.canales()[0]);
    await f.whenStable();
    expect(ir).toHaveBeenCalledExactlyOnceWith(...aInspeccion);
    expect(p.confirmado()).toBe(true);
    expect(f.nativeElement.querySelector('.visor.leido')).not.toBeNull();
    expect(f.nativeElement.querySelector('.frase').textContent).toBe('Código leído');

    conocida = undefined;
    verificar.mockResolvedValue({ valida: false, objeto: null });
    await p.leer(p.canales()[0]);
    await f.whenStable();
    expect(p.confirmado()).toBe(false);
    expect(f.nativeElement.querySelector('.visor.leido')).toBeNull();
  });

  it('no anuncia NFC mientras no funcione, y una dirección mala se dice junto a su campo', async () => {
    const { p, raiz, texto } = await escanear();
    expect(texto).not.toMatch(/NFC|No disponible/);
    p.manual.set(true);
    p.url = 'https://otra.cosa/x';
    await p.usarUrl();
    TestBed.tick();
    await new Promise((r) => setTimeout(r));
    expect(raiz.querySelector('#manual .ui-campo__error')!.textContent).toContain('Esa dirección no es de una etiqueta');
    expect(raiz.querySelector('.vt-aviso--error')).toBeNull();
  });
});
