import { TestBed } from '@angular/core/testing';
import { GpsMedido, MAXIMO_MS, MINIMO_MS, MedidorGps } from './medidor';

describe('medir la ubicación de la ovitrampa', () => {
  let medidor: MedidorGps;
  let emitir: (precision: number, lat?: number) => void;
  let fallar: (e: unknown) => void;
  const soltar = vi.fn(async () => undefined);

  beforeEach(() => {
    vi.useFakeTimers();
    soltar.mockClear();
    medidor = TestBed.inject(MedidorGps);
    medidor.soltar = soltar;
    medidor.vigilar = async (alLeer) => {
      emitir = (precision, lat = -3.25) => alLeer({ coords: { latitude: lat, longitude: -79.95, accuracy: precision } } as never);
      fallar = (e) => alLeer(null, e);
      return 'v1';
    };
  });
  afterEach(() => vi.useRealTimers());

  const empezar = (limite = 15, señal = new AbortController().signal) => {
    const vistas: number[] = [];
    let fin: GpsMedido | null | undefined;
    let error: unknown;
    medidor.medir({ limite, señal, alMejorar: (g) => vistas.push(g.precision) }).then((g) => (fin = g), (e) => (error = e));
    return { vistas, fin: () => fin, error: () => error };
  };

  it('mide al menos 10 s y se queda con la mejor lectura, no con la última', async () => {
    expect([MINIMO_MS, MAXIMO_MS]).toEqual([10_000, 30_000]);
    const m = empezar();
    await vi.advanceTimersByTimeAsync(1000);
    emitir(12, -3.1);
    emitir(6, -3.2);
    emitir(11, -3.3);
    await vi.advanceTimersByTimeAsync(8900);
    expect(m.fin()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(100);
    expect(m.fin()).toEqual({ lat: -3.2, lng: -79.95, precision: 6 });
    expect(m.vistas).toEqual([12, 6]);
    expect(soltar).toHaveBeenCalledExactlyOnceWith('v1');
  });

  it('si a los 10 s no llega al límite, sigue hasta que llegue', async () => {
    const m = empezar();
    await vi.advanceTimersByTimeAsync(0);
    emitir(22);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(m.fin()).toBeUndefined();
    emitir(14);
    await vi.advanceTimersByTimeAsync(0);
    expect(m.fin()!.precision).toBe(14);
  });

  it('a los 30 s termina con la mejor aunque no llegue', async () => {
    const m = empezar();
    await vi.advanceTimersByTimeAsync(0);
    emitir(22);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.fin()!.precision).toBe(22);
    expect(soltar).toHaveBeenCalledOnce();
  });

  it('redondea la precisión hacia arriba: 15,04 no pasa por 15', async () => {
    const m = empezar();
    await vi.advanceTimersByTimeAsync(0);
    emitir(15.04);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.fin()!.precision).toBe(15.1);
  });

  it('una precisión de 0 es «no se sabe» y no cuenta', async () => {
    const m = empezar();
    await vi.advanceTimersByTimeAsync(0);
    emitir(0);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(m.vistas).toEqual([]);
    expect(m.error()).toBeInstanceOf(Error);
  });

  it('con el permiso negado termina enseguida; otro fallo no corta la medición', async () => {
    const m = empezar();
    await vi.advanceTimersByTimeAsync(0);
    fallar({ code: 2, message: 'x' });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.error()).toBeUndefined();
    fallar({ code: 'OS-PLUG-GLOC-0003', message: 'Location permission request was denied.' });
    await vi.advanceTimersByTimeAsync(0);
    expect(m.error()).toMatchObject({ code: 'OS-PLUG-GLOC-0003' });
    expect(soltar).toHaveBeenCalledOnce();
  });

  it('al salir de la pantalla suelta el GPS y no devuelve nada', async () => {
    const corte = new AbortController();
    const m = empezar(15, corte.signal);
    await vi.advanceTimersByTimeAsync(0);
    emitir(5);
    corte.abort();
    await vi.advanceTimersByTimeAsync(0);
    expect(m.fin()).toBeNull();
    expect(soltar).toHaveBeenCalledOnce();
  });
});
