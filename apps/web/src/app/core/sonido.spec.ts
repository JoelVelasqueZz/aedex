import { TestBed } from '@angular/core/testing';
import { Preferencias } from './preferencias';
import { Sonido } from './sonido';

/** Los navegadores no dejan sonar antes de que la persona interactúe con la página. */
describe('Sonido de alertas', () => {
  afterEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  const audio = (resume: () => Promise<void>) => {
    const nodo = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), frequency: { value: 0 }, gain: { value: 0 } };
    const creados = vi.fn();
    vi.stubGlobal('AudioContext', class {
      state = 'suspended';
      currentTime = 0;
      destination = {};
      resume = resume;
      createOscillator = () => nodo;
      createGain = () => nodo;
      constructor() {
        creados();
      }
    });
    return { nodo, creados };
  };
  const activar = () => TestBed.inject(Preferencias).cambiar({ sonido: true });
  const interactuar = () => document.dispatchEvent(new Event('pointerdown'));

  it('apagado por defecto: no crea audio', () => {
    const { creados } = audio(async () => {});
    const sonido = TestBed.inject(Sonido);
    interactuar();
    sonido.tocar();
    expect(creados).not.toHaveBeenCalled();
  });

  it('encendido pero sin interacción todavía: no crea audio', () => {
    const { creados } = audio(async () => {});
    activar();
    TestBed.inject(Sonido).tocar();
    expect(creados).not.toHaveBeenCalled();
  });

  it('encendido y tras interactuar, suena', async () => {
    const { nodo } = audio(async () => {});
    activar();
    const sonido = TestBed.inject(Sonido);
    interactuar();
    sonido.tocar();
    await Promise.resolve();
    expect(nodo.start).toHaveBeenCalled();
  });

  it('si el audio está bloqueado no lanza nada ni suena', async () => {
    const { nodo } = audio(() => Promise.reject(new Error('NotAllowedError')));
    activar();
    const sonido = TestBed.inject(Sonido);
    interactuar();
    expect(() => sonido.tocar()).not.toThrow();
    await new Promise((r) => setTimeout(r));
    expect(nodo.start).not.toHaveBeenCalled();
  });

  it('sin Web Audio tampoco falla', () => {
    vi.stubGlobal('AudioContext', undefined);
    activar();
    const sonido = TestBed.inject(Sonido);
    interactuar();
    expect(() => sonido.tocar()).not.toThrow();
  });
});
