import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ActionSheetController } from '@ionic/angular';
import { Preferences } from '@capacitor/preferences';
import { Sincronizador } from '../cola/sincronizador';
import { ListaParroquias, Parroquia, Parroquias, textoFuentes } from '../core/parroquias';
import { Trampa } from '../core/trampas';
import { Sesion } from '../core/sesion';
import { consulta } from '../revision/revision';
import { RevisionPage } from '../revision/revision.page';
import { tokenDePrueba } from '../testing/testing';
import { opcionesDe } from './filtro-parroquia';
import { MapaPage } from './mapa.page';
import { RutaPage } from './ruta.page';

const LISTA: ListaParroquias = {
  fuentes: { oficiales: { fuente: 'Ministerio de Gobierno (CONALI)', licencia: 'CC BY 4.0', edicion: '2026' }, urbanas: { fuente: 'Prefectura de El Oro', licencia: 'no declarada por la fuente; información pública (LOTAIP 2023)' } },
  parroquias: [
    { codigo: '070152', etiqueta: 'El Retiro', canton: 'Machala', cabecera: false, urbanas: [] },
    { codigo: '070150', etiqueta: 'Machala (cabecera)', canton: 'Machala', cabecera: true, urbanas: [{ codigo: 'u1', etiqueta: 'Puerto Bolívar', nota: 'Una nota.' }] },
    { codigo: '070351', etiqueta: 'Bellamaría (Balsas)', canton: 'Balsas', cabecera: false, urbanas: [] },
  ],
};
const trampa = (n: string, parroquia_id: string, urbana_id?: string): Trampa => ({
  objeto_id: n, nombre: `OV-${n}`, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z', ubicacion: { type: 'Point', coordinates: [-79.96, -3.26] }, parroquia_id, urbana_id,
});
const RUTA = [trampa('1', '070150', 'u1'), trampa('2', '070150'), trampa('3', '070152')];

describe('parroquias en la app', () => {
  let api: HttpTestingController;
  let hoja: { header: string; subHeader?: string; buttons: { text: string; handler?: () => void }[] };
  let pedidas: string[];
  const texto = (f: ComponentFixture<unknown>) => (f.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
  const pulsar = (t: string) => hoja.buttons.find((b) => b.text === t)!.handler!();

  /** Contesta lo que pida la pantalla; sin señal, todo falla. */
  const atender = async (senal = true) => {
    for (let i = 0; i < 20; i++) {
      await new Promise((r) => setTimeout(r));
      for (const p of api.match(() => true)) {
        const ruta = p.request.urlWithParams.replace(/^.*\/api\//, '');
        pedidas.push(ruta);
        if (!senal) p.error(new ProgressEvent('error'));
        else if (ruta === 'trampas') p.flush(RUTA);
        else if (ruta === 'parroquias') p.flush(LISTA);
        else if (ruta === 'zonas') p.flush([{ id: 'z', nombre: 'Centro (simulado)' }]);
        else if (ruta === 'parroquias/geojson') p.flush({ features: [] });
        else if (ruta.startsWith('inspecciones/revision')) p.flush({ items: [], siguiente: null });
        else p.flush([]);
      }
    }
  };

  beforeEach(() => {
    localStorage.clear();
    pedidas = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        { provide: ActionSheetController, useValue: { create: async (o: typeof hoja) => ((hoja = o), { present: async () => undefined }) } },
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

  it('solo ofrece las que tienen ovitrampas, por cantón y con las urbanas tras su cabecera', () => {
    expect(opcionesDe(LISTA.parroquias, RUTA)).toEqual([
      { codigo: '070150', texto: 'Machala (cabecera): 2' },
      { codigo: 'u1', texto: 'Puerto Bolívar, urbana de Machala: 1' },
      { codigo: '070152', texto: 'El Retiro (Machala): 1' },
    ]);
    // Una ruta guardada antes de existir las parroquias no ofrece nada
    expect(opcionesDe(LISTA.parroquias, [{ ...RUTA[0], parroquia_id: undefined, urbana_id: undefined }])).toEqual([]);
  });

  it('no repite el cantón: ni en la cabecera que se llama igual ni en una urbana de nombre repetido', () => {
    const p = (codigo: string, etiqueta: string, canton: string, urbanas: object[] = []) => ({ codigo, etiqueta, canton, cabecera: true, urbanas }) as unknown as Parroquia;
    const t = (parroquia_id: string, urbana_id?: string) => ({ parroquia_id, urbana_id }) as unknown as Trampa;
    const lista = [p('1', 'Arenillas', 'Arenillas'), p('2', 'Machala (cabecera)', 'Machala', [{ codigo: 'u2', etiqueta: 'Machala (urbana)' }, { codigo: 'u3', etiqueta: 'Jambelí (Machala)' }])];
    expect(opcionesDe(lista, [t('1'), t('2', 'u2'), t('2', 'u3')]).map((o) => o.texto)).toEqual([
      'Arenillas (cabecera): 1', 'Machala (cabecera): 2', 'Machala, urbana de Machala: 1', 'Jambelí, urbana de Machala: 1',
    ]);
  });

  it('distingue la fuente oficial de la de las urbanas, y sin urbanas no nombra a la Prefectura', () => {
    expect(textoFuentes(LISTA.fuentes)).toBe(
      'Límites oficiales: Ministerio de Gobierno (CONALI), 2026, CC BY 4.0, simplificados para dibujar. Parroquias urbanas: Prefectura de El Oro (licencia: no declarada por la fuente; información pública (LOTAIP 2023)).',
    );
    expect(textoFuentes({ ...LISTA.fuentes, urbanas: null })).not.toContain('Prefectura');
  });

  it('«Hoy» se queda con la parroquia elegida y vuelve a la ruta entera', async () => {
    const f = TestBed.createComponent(RutaPage);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await atender();
    await f.whenStable();
    // La ruta pasa antes por el almacén del teléfono, que tarda lo que tarda
    await vi.waitFor(async () => { await atender(); expect(f.componentInstance.avance().total).toBe(3); expect(texto(f)).toContain('Todas las parroquias'); });
    (f.nativeElement as HTMLElement).querySelector<HTMLElement>('app-filtro-parroquia button')!.click();
    await atender();
    pulsar('Machala (cabecera): 2');
    await f.whenStable();
    expect(f.componentInstance.avance().total).toBe(2);
    expect(texto(f)).toContain('Solo Machala (cabecera)');
    pulsar('Puerto Bolívar, urbana de Machala: 1');
    await f.whenStable();
    expect(f.componentInstance.avance().total).toBe(1);
    expect(f.componentInstance.siguiente()!.id).toBe('1');
    pulsar('Todas las parroquias');
    expect(f.componentInstance.avance().total).toBe(3);
  });

  it('sin señal filtra con la última copia', async () => {
    await Preferences.set({ key: 'ruta', value: JSON.stringify(RUTA) });
    await Preferences.set({ key: 'parroquias', value: JSON.stringify(LISTA) });
    const f = TestBed.createComponent(RutaPage);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await atender(false);
    await f.whenStable();
    expect(texto(f)).toContain('Todas las parroquias');
    TestBed.inject(Parroquias).elegida.set('070152');
    await f.whenStable();
    expect(f.componentInstance.avance().total).toBe(1);
  });

  it('una parroquia que ya no está en la ruta no deja la pantalla vacía', async () => {
    TestBed.inject(Parroquias).elegida.set('070351');
    const f = TestBed.createComponent(RutaPage);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await atender();
    await f.whenStable();
    expect(TestBed.inject(Parroquias).elegida()).toBe('');
    expect(f.componentInstance.avance().total).toBe(3);
  });

  it('el mapa filtra igual, marca lo simulado y dice las fuentes', async () => {
    const f = TestBed.createComponent(MapaPage);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await atender();
    f.componentInstance.abierto.set(true);
    TestBed.inject(Parroquias).elegida.set('u1');
    await f.whenStable();
    expect(f.componentInstance.marcas().map((m) => m.id)).toEqual(['1']);
    expect(pedidas).toContain('parroquias/geojson');
    expect(texto(f)).toContain('SIMULADO');
    expect(texto(f)).toContain('Puerto Bolívar: Una nota.');
    expect(texto(f)).toContain('Cada cabecera cantonal incluye sus parroquias urbanas');
    expect(texto(f)).toContain('Parroquias urbanas: Prefectura de El Oro');
  });

  it('Revisión ofrece las del cantón elegido y las manda al servidor', async () => {
    const f = TestBed.createComponent(RevisionPage);
    f.autoDetectChanges();
    void f.componentInstance.ionViewWillEnter();
    await atender();
    await f.whenStable();
    expect(texto(f)).not.toContain('Todas las parroquias');
    await f.componentInstance.elegirCanton();
    pulsar('Machala');
    await atender();
    await f.whenStable();
    expect(texto(f)).toContain('Todas las parroquias');
    void f.componentInstance.elegirParroquia();
    await atender();
    expect(hoja.buttons.map((b) => b.text)).toEqual(['Todas las parroquias', 'El Retiro', 'Machala (cabecera)', 'Puerto Bolívar, urbana', 'Cancelar']);
    pulsar('Puerto Bolívar, urbana');
    await atender();
    expect(pedidas.at(-1)).toContain('canton=Machala&parroquia=u1');
    // Otro cantón empieza sin parroquia
    await f.componentInstance.elegirCanton();
    pulsar('Balsas');
    await atender();
    expect(pedidas.at(-1)).not.toContain('parroquia=');
    expect(consulta({ parroquia: '' })).toBe('limite=30');
  });
});
