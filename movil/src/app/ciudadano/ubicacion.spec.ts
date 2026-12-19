import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { AlertController } from '@ionic/angular';
import { IDBFactory } from 'fake-indexeddb';
import { ColaInspecciones } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { ReportarPage } from './reportar.page';

/** El punto exacto no puede quedar en el teléfono: ni en el borrador, ni en la cola. */
describe('ubicación del reporte ciudadano', () => {
  const EXACTAS = /258149|955451/;
  let pagina: ReportarPage;
  let cola: ColaInspecciones;
  const volcado = async () =>
    JSON.stringify([await cola.listar(), await cola.buscarBorrador('9', 'reporte'), { ...localStorage }]);

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    localStorage.clear();
    Object.defineProperty(navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (ok: PositionCallback) =>
          ok({ coords: { latitude: -3.258149, longitude: -79.955451, accuracy: 6 }, timestamp: 0 } as GeolocationPosition),
      },
    });
    const alerta = { present: async () => undefined, onDidDismiss: async () => ({ role: 'confirm' }) };
    TestBed.configureTestingModule({
      providers: [
        { provide: Router, useValue: { navigateByUrl: async () => true } },
        { provide: AlertController, useValue: { create: async () => alerta } },
        { provide: Sincronizador, useValue: { sincronizar: async () => undefined } },
      ],
    });
    TestBed.inject(Sesion).usar(tokenDePrueba('CIUDADANO', '9'));
    cola = TestBed.inject(ColaInspecciones);
    pagina = TestBed.runInInjectionContext(() => new ReportarPage());
  });

  it('se redondea al capturarla, y ni el borrador ni la cola ven la exacta', async () => {
    await pagina.ionViewWillEnter();
    expect(pagina.ubicacion()).toEqual({ lat: -3.258, lng: -79.955 });

    pagina.tipo.set('TANQUE');
    TestBed.tick();
    await vi.waitFor(async () => expect(await cola.buscarBorrador('9', 'reporte')).toBeTruthy());
    expect(await volcado()).not.toMatch(EXACTAS);

    await pagina.enviar();
    expect((await cola.listar())[0].datos).toMatchObject({ ubicacion: { lat: -3.258, lng: -79.955 } });
    expect(await volcado()).not.toMatch(EXACTAS);
  });
});
