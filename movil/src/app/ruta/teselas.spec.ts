import { MAXIMO_TESELAS, obtenerTesela } from './teselas';

const DIA = 86_400_000;

function almacenFalso() {
  const m = new Map<string, Response>();
  return {
    m,
    match: async (url: string) => m.get(url)?.clone(),
    put: async (url: string, r: Response) => void m.set(url, r),
    keys: async () => [...m.keys()],
    delete: async (url: string) => m.delete(url),
  };
}

describe('teselas vistas', () => {
  const red = () => vi.fn(async () => new Response('png'));

  it('pide una vez y después sale de la caché', async () => {
    const almacen = almacenFalso();
    const pedir = red();
    await obtenerTesela('u1', almacen, pedir, 0);
    const segunda = await obtenerTesela('u1', almacen, pedir, 20 * DIA);
    expect(await segunda.text()).toBe('png');
    expect(pedir).toHaveBeenCalledTimes(1);
  });

  it('a los 30 días la renueva, y si no hay red usa la vieja', async () => {
    const almacen = almacenFalso();
    await obtenerTesela('u1', almacen, red(), 0);
    const nueva = red();
    await obtenerTesela('u1', almacen, nueva, 31 * DIA);
    expect(nueva).toHaveBeenCalledTimes(1);
    const sinRed = vi.fn(async () => Promise.reject(new Error('sin red')));
    expect(await (await obtenerTesela('u1', almacen, sinRed, 70 * DIA)).text()).toBe('png');
  });

  it('no guarda respuestas de error', async () => {
    const almacen = almacenFalso();
    await expect(obtenerTesela('u1', almacen, async () => new Response('no', { status: 429 }), 0)).rejects.toThrow();
    expect(almacen.m.size).toBe(0);
  });

  it('borra las más antiguas al pasar del máximo', async () => {
    const almacen = almacenFalso();
    for (let i = 0; i <= MAXIMO_TESELAS; i++) await obtenerTesela(`u${i}`, almacen, red(), i);
    expect(almacen.m.size).toBe(MAXIMO_TESELAS);
    expect(almacen.m.has('u0')).toBe(false);
  });
});
