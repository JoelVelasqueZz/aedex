import * as L from 'leaflet';

/** Unas pocas rutas de trabajo; cada tesela pesa unos 20 KB. */
export const MAXIMO_TESELAS = 400;
/** OpenStreetMap pide conservarlas al menos 7 días. */
const VIGENCIA_MS = 30 * 86_400_000;

type Almacen = {
  match(url: string): Promise<Response | undefined>;
  put(url: string, respuesta: Response): Promise<unknown>;
  keys(): Promise<readonly (string | Request)[]>;
  delete(url: string | Request): Promise<unknown>;
};

/** Una tesela ya vista no se vuelve a pedir. Solo guarda las que el mapa pidió para mostrarlas. */
export async function obtenerTesela(
  url: string,
  almacen: Almacen,
  pedir: (url: string) => Promise<Response> = (u) => fetch(u),
  ahora = Date.now(),
): Promise<Response> {
  const guardada = await almacen.match(url);
  if (guardada && ahora - Number(guardada.headers.get('x-guardada')) < VIGENCIA_MS) return guardada;
  try {
    const respuesta = await pedir(url);
    if (!respuesta.ok) throw new Error(`Tesela ${respuesta.status}`);
    const cuerpo = await respuesta.arrayBuffer();
    const copia = new Response(cuerpo, { headers: { 'content-type': 'image/png', 'x-guardada': String(ahora) } });
    await almacen.put(url, copia.clone());
    const claves = await almacen.keys();
    for (const vieja of claves.slice(0, Math.max(0, claves.length - MAXIMO_TESELAS))) await almacen.delete(vieja);
    return copia;
  } catch (e) {
    if (guardada) return guardada;
    throw e;
  }
}

/** Capa de Leaflet que pasa por la caché; sin Cache Storage (o si falla) carga la imagen como siempre. */
class CapaConCache extends L.TileLayer {
  protected override createTile(coords: L.Coords, listo: L.DoneCallback): HTMLElement {
    const img = document.createElement('img');
    img.alt = '';
    const url = this.getTileUrl(coords);
    let local = '';
    img.onload = () => {
      if (local) URL.revokeObjectURL(local);
      listo(undefined, img);
    };
    img.onerror = () => listo(new Error('tesela'), img);
    void caches
      .open('teselas')
      .then((almacen) => obtenerTesela(url, almacen))
      .then((r) => r.blob())
      .then((b) => (img.src = local = URL.createObjectURL(b)))
      .catch(() => (img.src = url));
    return img;
  }
}

export function capaConCache(plantilla: string, opciones: L.TileLayerOptions): L.TileLayer {
  return 'caches' in globalThis ? new CapaConCache(plantilla, opciones) : L.tileLayer(plantilla, opciones);
}
