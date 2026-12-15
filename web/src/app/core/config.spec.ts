import { CONFIG_POR_DEFECTO, normalizarTiles } from './config';

describe('configuración de teselas', () => {
  it('por defecto: Stadia claro y oscuro con las tres atribuciones, y OSM de respaldo', () => {
    const t = CONFIG_POR_DEFECTO.tiles;
    expect(t.claro.url).toContain('tiles.stadiamaps.com/tiles/alidade_smooth/');
    expect(t.oscuro.url).toContain('alidade_smooth_dark');
    for (const texto of ['Stadia Maps', 'OpenMapTiles', 'OpenStreetMap']) expect(t.claro.atribucion).toContain(texto);
    expect(t.respaldo.url).toContain('tile.openstreetmap.org');
  });

  it('ninguna URL por defecto lleva clave', () => {
    expect(JSON.stringify(CONFIG_POR_DEFECTO)).not.toMatch(/api_key|[?&]key=/);
  });

  it('acepta el formato anterior, con un solo proveedor', () => {
    const t = normalizarTiles({ url: 'https://x/{z}/{x}/{y}.png', atribucion: 'X', maxZoom: 18 });
    expect([t.claro.url, t.oscuro.url, t.maxZoom]).toEqual(['https://x/{z}/{x}/{y}.png', 'https://x/{z}/{x}/{y}.png', 18]);
  });

  it('sin nada, los valores por defecto', () => {
    expect(normalizarTiles(undefined)).toEqual(CONFIG_POR_DEFECTO.tiles);
  });
});
