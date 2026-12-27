import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { Preferences } from '@capacitor/preferences';
import { Sincronizador } from '../cola/sincronizador';
import { Demo } from '../core/demo/demo';
import { Parroquias } from '../core/parroquias';
import { Sesion } from '../core/sesion';
import { Trampa } from '../core/trampas';
import { CANALES_LECTURA } from '../etiquetas/canales';
import { EscanearPage } from '../etiquetas/escanear.page';
import { tokenDePrueba } from '../testing/testing';
import { AvisoSinLectura } from './aviso-sin-lectura';
import { MapaPage } from './mapa.page';
import { RutaPage } from './ruta.page';

const LISTA = {
  fuentes: { oficiales: { fuente: 'CONALI', licencia: 'CC BY 4.0', edicion: '2026' }, urbanas: null },
  parroquias: [
    { codigo: '070150', etiqueta: 'Machala (cabecera)', canton: 'Machala', cabecera: true, urbanas: [{ codigo: 'u1', etiqueta: 'Puerto Bolívar' }] },
    { codigo: '070152', etiqueta: 'El Retiro', canton: 'Machala', cabecera: false, urbanas: [] },
    { codigo: '070950', etiqueta: 'Pasaje', canton: 'Pasaje', cabecera: true, urbanas: [] },
  ],
};
const ID_PASAJE = '9f2c7d10-3b6a-4e58-8d21-5a4c1b7e9f03';
const trampa = (id: string, parroquia_id?: string, urbana_id?: string): Trampa => ({
  objeto_id: id, nombre: `OV-${id.slice(0, 4)}`, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] }, parroquia_id, urbana_id,
});
const RUTA = [trampa('puerto', '070150', 'u1'), trampa('centro', '070150'), trampa('retiro', '070152'), trampa(ID_PASAJE, '070950')];
const lectura = (objeto_id: string, dias: number | null) => ({ objeto_id, nombre: null, zona_id: 'z', ultima_lectura: dias === null ? null : new Date(Date.now() - dias * 86_400_000).toISOString() });

describe('las parroquias de cada técnico', () => {
  let api: HttpTestingController;
  let hoja: { buttons: { text: string; handler?: () => void }[] };
  let mias: string[] | null;
  let ruta: Trampa[];
  let lecturas: object[];
  let pedidas: string[];
  const texto = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const opciones = () => hoja.buttons.map((b) => b.text);
  const avisado = vi.fn(async () => undefined);

  const atender = async (senal = true) => {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r));
      for (const p of api.match(() => true)) {
        const que = p.request.urlWithParams.replace(/^.*\/api\//, '');
        pedidas.push(que);
        if (!senal) p.error(new ProgressEvent('error'));
        else if (que === 'trampas') p.flush(ruta);
        else if (que === 'parroquias') p.flush(LISTA);
        else if (que === 'zonas') p.flush([{ id: 'z', nombre: 'Centro' }]);
        else if (que === 'parroquias/geojson') p.flush({ features: [] });
        else if (que === 'trampas/ultimas-lecturas') p.flush(lecturas);
        else if (que === 'trampas/cobertura') p.flush({ total: { activas: 185, visitadas: 100, porcentaje: 54.1 } });
        else if (que === 'asignaciones/mias' && mias) p.flush({ parroquias: mias });
        else if (que === 'asignaciones/mias') p.flush({}, { status: 503, statusText: 'x' });
        else p.flush([]);
      }
    }
  };
  const abrir = async <T extends RutaPage | MapaPage>(pagina: new (...a: never[]) => T, senal = true) => {
    const f = TestBed.createComponent(pagina as new () => T);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await vi.waitFor(async () => { await atender(senal); expect(f.componentInstance.lista().length).toBe(ruta.length); });
    await atender(senal);
    await f.whenStable();
    return f;
  };
  const elegir = async (f: ComponentFixture<unknown>, opcion: string) => {
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>('app-filtro-parroquia button')!.click();
    await atender();
    hoja.buttons.find((b) => b.text === opcion)!.handler!();
    await f.whenStable();
  };

  beforeEach(() => {
    localStorage.clear();
    avisado.mockClear();
    pedidas = [];
    mias = ['u1', '070152'];
    ruta = RUTA;
    lecturas = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: CANALES_LECTURA, useValue: { canal: 'NFC', titulo: 'x', disponible: async () => false }, multi: true },
        { provide: ActionSheetController, useValue: { create: async (o: typeof hoja) => ((hoja = o), { present: async () => undefined }) } },
        { provide: AvisoSinLectura, useValue: { sincronizar: avisado } },
        {
          provide: Sincronizador,
          useValue: {
            pendientes: signal(0), rechazadas: signal(0), enviando: signal(false), ultimoEnvio: signal(null), fallo: signal(null),
            contar: async () => undefined, propias: async () => [],
          },
        },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba());
    api = TestBed.inject(HttpTestingController);
  });
  afterEach(() => localStorage.clear());

  it('«Hoy» abre con las suyas, y «Ver todas» y «Mis parroquias» van y vuelven', async () => {
    const f = await abrir(RutaPage);
    expect(f.componentInstance.avance().total).toBe(2);
    expect(texto(f)).toContain('Mis parroquias');
    await elegir(f, 'Ver todas');
    expect(opciones().slice(0, 2)).toEqual(['Mis parroquias', 'Ver todas']);
    expect(f.componentInstance.avance().total).toBe(4);
    expect(texto(f)).toContain('Todas las parroquias');
    await elegir(f, 'Pasaje (cabecera): 1');
    expect(f.componentInstance.avance().total).toBe(1);
    await elegir(f, 'Mis parroquias');
    expect(f.componentInstance.avance().total).toBe(2);
  });

  it('la semana, las atrasadas y el aviso del teléfono cuentan solo lo que se ve', async () => {
    lecturas = [lectura('puerto', 0), lectura('centro', 30), lectura('retiro', 30), lectura(ID_PASAJE, null)];
    const f = await abrir(RutaPage);
    expect(texto(f)).toContain('Esta semana: 1 de 2 ovitrampas visitadas');
    expect(f.componentInstance.cuantasAtrasadas()).toBe(1);
    expect(avisado).toHaveBeenLastCalledWith(1, 7);
    await elegir(f, 'Ver todas');
    expect(texto(f)).toContain('Esta semana: 100 de 185 ovitrampas visitadas');
    expect(f.componentInstance.cuantasAtrasadas()).toBe(3);
    expect(avisado).toHaveBeenLastCalledWith(3, 7);
  });

  it('el mapa abre igual', async () => {
    const f = await abrir(MapaPage);
    expect(f.componentInstance.marcas().map((m) => m.id)).toEqual(['puerto', 'retiro']);
    await elegir(f, 'Ver todas');
    expect(f.componentInstance.marcas()).toHaveLength(4);
  });

  it('una recién instalada, aún sin parroquia, se ve siempre', async () => {
    ruta = [...RUTA, trampa('nueva')];
    const f = await abrir(MapaPage);
    expect(f.componentInstance.marcas().map((m) => m.id)).toEqual(['puerto', 'retiro', 'nueva']);
  });

  it('sin parroquias asignadas ve todas, con una nota', async () => {
    mias = [];
    const f = await abrir(RutaPage);
    expect(f.componentInstance.avance().total).toBe(4);
    expect(texto(f)).toContain('Aún no tienes parroquias asignadas');
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>('app-filtro-parroquia button')!.click();
    await atender();
    expect(opciones()[0]).toBe('Todas las parroquias');
    expect(opciones()).not.toContain('Mis parroquias');
  });

  it('si nunca se pudo saber, ve todas y no afirma que no tenga', async () => {
    mias = null;
    const f = await abrir(RutaPage);
    expect(f.componentInstance.avance().total).toBe(4);
    expect(texto(f)).not.toContain('Aún no tienes parroquias asignadas');
  });

  it('sin señal usa la última asignación guardada de esta cuenta, no la de otra', async () => {
    await Preferences.set({ key: 'ruta', value: JSON.stringify(RUTA) });
    await Preferences.set({ key: 'asignadas:7', value: '["070950"]' });
    await Preferences.set({ key: 'asignadas:8', value: '["070152"]' });
    const f = await abrir(RutaPage, false);
    expect(f.componentInstance.avance().total).toBe(1);
    expect(texto(f)).toContain('Mis parroquias');
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '8'));
    expect(TestBed.inject(Parroquias).mias()).toBe(false);
    void f.componentInstance.ionViewWillEnter();
    await atender(false);
    expect(f.componentInstance.avance().total).toBe(1);
    expect(f.componentInstance.siguiente()!.id).toBe('retiro');
  });

  it('guarda la asignación en el teléfono, y otra cuenta empieza con las suyas aunque antes se viera todo', async () => {
    const f = await abrir(RutaPage);
    expect((await Preferences.get({ key: 'asignadas:7' })).value).toBe('["u1","070152"]');
    await elegir(f, 'Ver todas');
    TestBed.inject(Sesion).usar(tokenDePrueba('TECNICO', '8'));
    void f.componentInstance.ionViewWillEnter();
    await atender();
    expect(f.componentInstance.avance().total).toBe(2);
  });

  it('si las suyas no tienen ovitrampas, lo dice en vez de darlas por leídas', async () => {
    mias = ['071050'];
    const f = await abrir(RutaPage);
    expect(texto(f)).toContain('Tus parroquias aún no tienen ovitrampas');
    expect(texto(f)).not.toContain('Leíste todas');
    await elegir(f, 'Ver todas');
    expect(f.componentInstance.avance().total).toBe(4);
  });

  it.each(['SUPERVISOR', 'ADMIN'])('%s ve todas y no pregunta por parroquias propias', async (rol) => {
    TestBed.inject(Sesion).usar(tokenDePrueba(rol, '1'));
    const f = await abrir(MapaPage);
    expect(f.componentInstance.marcas()).toHaveLength(4);
    expect(pedidas).not.toContain('asignaciones/mias');
    expect(texto(f)).not.toContain('asignadas');
  });

  it('con los datos de demostración no filtra', async () => {
    await abrir(RutaPage);
    expect(TestBed.inject(Parroquias).mias()).toBe(true);
    TestBed.inject(Demo).datos.set(true);
    expect(TestBed.inject(Parroquias).mias()).toBe(false);
  });

  it('el QR de otra zona se abre sin quitar el filtro ni preguntar al servidor', async () => {
    await abrir(RutaPage);
    expect(TestBed.inject(Parroquias).mias()).toBe(true);
    const ir = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
    const f = TestBed.createComponent(EscanearPage);
    await f.componentInstance.ionViewWillEnter();
    f.componentInstance.url = `https://vt.ec/${ID_PASAJE}?s=abc`;
    await f.componentInstance.usarUrl();
    expect(ir).toHaveBeenCalledExactlyOnceWith(['/inspeccion', ID_PASAJE], { queryParams: { canal: 'QR', firma: 'abc' } });
    api.expectNone((r) => r.url.includes('/api/objetos'));
  });
});
