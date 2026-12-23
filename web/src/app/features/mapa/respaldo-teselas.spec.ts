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
      { barrio: nada, punto: nada, mapa: nada, mover: nada },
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
});
