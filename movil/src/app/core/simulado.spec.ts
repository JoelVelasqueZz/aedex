import 'fake-indexeddb/auto';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { Preferences } from '@capacitor/preferences';
import { IDBFactory } from 'fake-indexeddb';
import { AppComponent } from '../app.component';
import { ApiReportes } from '../ciudadano/api-reportes';
import { MisReportesPage } from '../ciudadano/mis-reportes.page';
import { PrevencionPage } from '../ciudadano/prevencion.page';
import { ReportarPage } from '../ciudadano/reportar.page';
import { ColaInspecciones } from '../cola/cola';
import { PendientesPage } from '../cola/pendientes.page';
import { Sincronizador } from '../cola/sincronizador';
import { PieDemo } from '../componentes/pie-demo';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { ApiHistorial } from '../historial/api-historial';
import { HistorialPage } from '../historial/historial.page';
import { tokenDePrueba } from '../testing/testing';
import { Demo } from './demo/demo';
import { Sesion } from './sesion';
import { Simulado, urlConfig } from './simulado';
import { Trampas } from './trampas';

const CLAVE = 'mostrar-etiqueta-simulado';

describe('interruptor de la etiqueta: lectura y caché', () => {
  let api: HttpTestingController;
  let simulado: Simulado;

  beforeEach(async () => {
    await Preferences.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
    api = TestBed.inject(HttpTestingController);
    simulado = TestBed.inject(Simulado);
  });

  const guardado = async () => (await Preferences.get({ key: CLAVE })).value;
  const sinRed = () => api.expectOne('/api/config').error(new ProgressEvent('error'));
  const asentar = () => new Promise((r) => setTimeout(r));

  it('el prefijo de los códigos de demostración se va con la etiqueta, y solo al mostrar', () => {
    simulado.usar(true);
    expect(simulado.codigo('SIM-MACHALA-05')).toBe('SIM-MACHALA-05');
    simulado.usar(false);
    expect([simulado.codigo('SIM-MACHALA-05'), simulado.codigo('OV-0001')]).toEqual(['MACHALA-05', 'OV-0001']);
  });

  it('en el navegador pide /api/config', () => expect(urlConfig()).toBe('/api/config'));

  it('nunca leído y sin conexión: se muestra', async () => {
    await simulado.cargar();
    sinRed();
    await asentar();
    expect(simulado.visible()).toBe(true);
  });

  it('lo leído se guarda y vale en el siguiente arranque sin conexión', async () => {
    await simulado.cargar();
    api.expectOne('/api/config').flush({ mostrarEtiquetaSimulado: false });
    await asentar();
    expect(simulado.visible()).toBe(false);
    expect(await guardado()).toBe('false');

    simulado.usar(true);
    await simulado.cargar();
    expect(simulado.visible()).toBe(false);
    sinRed();
    await asentar();
    expect(simulado.visible()).toBe(false);
  });

  it('el arranque no espera al gateway', async () => {
    await simulado.cargar();
    expect(api.match('/api/config')).toHaveLength(1);
  });

  it.each(['', 'basura', 'null'])('con la caché dañada (%j) se muestra', async (value) => {
    await Preferences.set({ key: CLAVE, value });
    await simulado.cargar();
    sinRed();
    expect(simulado.visible()).toBe(true);
  });

  it.each([{}, { mostrarEtiquetaSimulado: 'false' }, null])('una respuesta rara (%j) no cambia lo guardado', async (cuerpo) => {
    await simulado.cargar();
    api.expectOne('/api/config').flush(cuerpo);
    await asentar();
    expect(simulado.visible()).toBe(true);
    expect(await guardado()).toBeNull();
  });
});

describe.each([true, false])('interruptor de la etiqueta en %s', (mostrar) => {
  const nada = () => 0;
  const reporte = { id: 'r1', tipo_criadero: 'TANQUE', tiene_foto: false, simulado: true, creado_en: '2026-12-18T10:00:00Z' };

  beforeEach(async () => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    await Preferences.clear();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        { provide: AlertController, useValue: {} },
        { provide: ApiReportes, useValue: { mios: async () => [reporte] } },
        { provide: ApiHistorial, useValue: {
          lista: async () => [{ id: 'i1', objeto_id: 'o1', timestamp: '2026-12-18T10:00:00Z', formulario: { estado: 'SECA', huevos: 0 }, fotos: [] }],
          numeros: async () => ({ hoy: 1, semana: 1, total: 1, positivas: 0, huevos: 0 }),
        } },
        { provide: Trampas, useValue: { conocidas: async () => [] } },
        { provide: ColaInspecciones, useValue: {
          borradores: async () => [], buscarBorrador: async () => undefined,
          enviadas: async () => [{ id: 'e1', usuario: '9', nombre: 'OV-01', enviado: 0 }],
        } },
        { provide: Sincronizador, useValue: {
          pendientes: nada, rechazadas: nada, ultimoEnvio: () => null, enviando: nada, fallo: nada, propias: async () => [], escucharRed: async () => undefined,
        } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
    TestBed.inject(Simulado).usar(mostrar);
  });

  async function crear<T>(tipo: Type<T>, entrar = false) {
    const f = TestBed.createComponent(tipo);
    if (entrar) await (f.componentInstance as { ionViewWillEnter(): Promise<void> }).ionViewWillEnter();
    await f.whenStable();
    return f.nativeElement as HTMLElement;
  }
  const chips = (raiz: HTMLElement) => [...raiz.querySelectorAll('.vt-chip')].filter((c) => c.textContent!.includes('SIMULADO'));

  it('reportar y «Mis reportes»', async () => {
    expect(chips(await crear(ReportarPage))).toHaveLength(mostrar ? 1 : 0);
    const mios = await crear(MisReportesPage, true);
    expect(mios.textContent).toContain('Enviado');
    expect(chips(mios)).toHaveLength(mostrar ? 1 : 0);
  });

  it('«Enviar» y «Historial», en modo demostración', async () => {
    TestBed.inject(Demo).datos.set(true);
    const pendientes = await crear(PendientesPage, true);
    expect(pendientes.textContent).toContain('OV-01');
    expect(chips(pendientes)).toHaveLength(mostrar ? 1 : 0);
    const historial = await crear(HistorialPage, true);
    // Una por pantalla: no se repite en cada fila
    expect(chips(historial)).toHaveLength(mostrar ? 1 : 0);
    expect(historial.querySelectorAll('li .vt-chip')).toHaveLength(0);
  });

  it('el rótulo del modo demostración sigue a la vista, con o sin la palabra', async () => {
    TestBed.inject(Demo).datos.set(true);
    const texto = (await crear(RotuloDemo)).textContent!.trim();
    expect(texto).toBe(mostrar ? 'SIMULADO · datos de demostración' : 'Datos de demostración');
  });

  it('el pie está siempre, en la raíz de la app', async () => {
    const texto = 'Demo académica · reportes e inspecciones simulados';
    expect((await crear(PieDemo)).textContent!.trim()).toBe(texto);
    expect((await crear(AppComponent)).querySelector('ion-app > app-pie-demo')!.textContent!.trim()).toBe(texto);
  });

  it('la situación real del Ministerio nunca lleva etiqueta y muestra su fuente y fecha', async () => {
    const f = TestBed.createComponent(PrevencionPage);
    const cargando = f.componentInstance.ionViewWillEnter();
    TestBed.inject(HttpTestingController)
      .expectOne('/api/datos/situacion/ciudadano')
      .flush({ tendencia: 'ESTABLE', mensaje: 'Los casos se mantienen.', fechaCorte: '2026-11-07', preliminar: true });
    await cargando;
    await f.whenStable();
    const texto = (f.nativeElement as HTMLElement).textContent!;
    expect(texto).not.toContain('SIMULADO');
    expect(texto).toContain('Ministerio de Salud hasta el 07/11/2026');
  });
});
