import { CONFIG_POR_DEFECTO } from '../../core/config';
import { Dibujo } from './dibujo';

type Entrada = { name: string; responseStatus: number };

describe('mapa base de respaldo', () => {
  let avisar: ((entradas: Entrada[]) => void) | undefined;
  let d: Dibujo;
  let caidas: number;

  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
    avisar = undefined;
    vi.stubGlobal(
      'PerformanceObserver',
      class {
        constructor(alLlegar: (lista: { getEntries(): Entrada[] }) => void) {
          avisar = (entradas) => alLlegar({ getEntries: () => entradas });
        }
        observe() {}
        disconnect() {
          avisar = undefined;
        }
      },
    );
    caidas = 0;
    const nada = () => undefined;
    d = new Dibujo(
      document.createElement('div'), [-3.26, -79.95], 14, CONFIG_POR_DEFECTO.tiles,
      { punto: nada, mapa: nada, mover: nada },
      { zoom: nada, escala: nada, movida: nada },
    );
    d.fondo(false, () => caidas++);
  });
  afterEach(() => {
    d.destruir();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const imagenes = () => [...d.mapa.getContainer().querySelectorAll<HTMLImageElement>('.leaflet-tile-pane img')];
  /** El navegador pinta la imagen (evento load) aunque la respuesta sea un 401. */
  const responder = (estado: number) => {
    for (const img of imagenes()) {
      avisar?.([{ name: img.src, responseStatus: estado }]);
      img.dispatchEvent(new Event('load'));
    }
  };

  it('un 401 que trae una imagen válida pasa a OpenStreetMap y lo dice una sola vez', () => {
    expect(imagenes()[0].src).toContain('stadiamaps.com');
    responder(401);
    expect(imagenes().every((i) => i.src.includes('tile.openstreetmap.org'))).toBe(true);
    expect(caidas).toBe(1);
  });

  it('con un 200 se queda en el proveedor principal', () => {
    responder(200);
    expect(imagenes()[0].src).toContain('stadiamaps.com');
    expect(caidas).toBe(0);
  });

  it('el estado de otra petición de la página no cuenta', () => {
    avisar?.([{ name: 'http://127.0.0.1:8080/api/inspecciones', responseStatus: 401 }]);
    expect(imagenes()[0].src).toContain('stadiamaps.com');
  });

  /** Como en el navegador: el estado de otro origen se ve solo si la imagen se pidió con CORS; si no, es 0. */
  const responderComoElNavegador = (estado: number) => {
    for (const img of imagenes()) {
      avisar?.([{ name: img.src, responseStatus: img.crossOrigin === null ? 0 : estado }]);
      img.dispatchEvent(new Event('load'));
    }
  };

  for (const estado of [401, 429, 503]) {
    it(`un ${estado} real con imagen de error pasa a OpenStreetMap`, () => {
      responderComoElNavegador(estado);
      expect(imagenes().length).toBeGreaterThan(0);
      expect(imagenes().every((i) => i.src.includes('tile.openstreetmap.org'))).toBe(true);
      expect(caidas).toBe(1);
    });
  }

  it('con el respaldo puesto, la atribución es solo la de OpenStreetMap y no se vuelve a pedir nada a Stadia', () => {
    const creditos = () => d.mapa.attributionControl.getContainer()!.textContent!;
    expect(creditos()).toContain('Stadia Maps');
    responderComoElNavegador(429);
    expect(creditos()).toContain('OpenStreetMap');
    expect(creditos()).not.toMatch(/Stadia|OpenMapTiles/);
    d.mapa.setView([-3.3, -79.9], 13, { animate: false });
    expect(imagenes().some((i) => i.src.includes('stadiamaps.com'))).toBe(false);
  });

  it('una respuesta buena no cambia de proveedor', () => {
    responderComoElNavegador(200);
    expect(imagenes()[0].src).toContain('stadiamaps.com');
    expect(caidas).toBe(0);
  });
});
