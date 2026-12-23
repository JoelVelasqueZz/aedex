import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { NavController, Platform } from '@ionic/angular';
import { Router, provideRouter } from '@angular/router';
import { Sesion } from '../core/sesion';
import { tokenDePrueba } from '../testing/testing';
import { BienvenidaPage } from './bienvenida.page';

describe('«Cómo usar AEDEX»', () => {
  const atras = vi.fn(async () => true);
  let alPulsar: ((seguir: () => void) => void) | undefined;
  let ir: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    localStorage.clear();
    atras.mockClear();
    alPulsar = undefined;
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        { provide: NavController, useValue: { navigateBack: atras } },
        { provide: Platform, useValue: { backButton: { subscribeWithPriority: (_: number, fn: typeof alPulsar) => ((alPulsar = fn), { unsubscribe: () => undefined }) } } },
      ],
    });
    ir = vi.spyOn(TestBed.inject(Router), 'navigateByUrl').mockResolvedValue(true);
  });
  afterEach(() => vi.restoreAllMocks());

  async function abrir(rol: string | null) {
    TestBed.inject(Sesion).usar(rol && tokenDePrueba(rol));
    const f = TestBed.createComponent(BienvenidaPage);
    await f.whenStable();
    const botones = () => [...(f.nativeElement as HTMLElement).querySelectorAll<HTMLButtonElement>('.acciones button')];
    const pulsar = async (texto: string) => {
      botones().find((b) => b.textContent!.trim() === texto)!.click();
      await f.whenStable();
    };
    return { f, botones: () => botones().map((b) => b.textContent!.trim()), pulsar };
  }

  it.each([['TECNICO', '/ajustes'], ['SUPERVISOR', '/ajustes'], ['ADMIN', '/ajustes'], ['CIUDADANO', '/ciudadano/ajustes']])(
    'con la sesión de %s, termina con «Entendido» y vuelve a %s, nunca al login',
    async (rol, mas) => {
      const { botones, pulsar } = await abrir(rol);
      expect(botones()).toEqual(['Siguiente', 'Volver a Más']);
      await pulsar('Volver a Más');
      await vi.waitFor(() => expect(atras).toHaveBeenLastCalledWith(mas));
      await pulsar('Siguiente');
      await pulsar('Siguiente');
      expect(botones()).toEqual(['Entendido']);
      await pulsar('Entendido');
      await vi.waitFor(() => expect(atras).toHaveBeenCalledTimes(2));
      expect(ir).not.toHaveBeenCalled();
    },
  );

  it('la primera vez, sin sesión, sigue llevando a la entrada', async () => {
    const { botones, pulsar } = await abrir(null);
    expect(botones()).toEqual(['Siguiente', 'Saltar']);
    await pulsar('Saltar');
    await vi.waitFor(() => expect(ir).toHaveBeenCalledWith('/login', { replaceUrl: true }));
    expect(atras).not.toHaveBeenCalled();
  });

  it('el gesto de volver retrocede un paso y en el primero sale a Más', async () => {
    const { f, pulsar } = await abrir('TECNICO');
    (f.componentInstance as { ionViewWillEnter?: () => void }).ionViewWillEnter?.();
    await pulsar('Siguiente');
    const seguir = vi.fn();
    alPulsar!(seguir);
    expect(f.componentInstance.indice()).toBe(0);
    alPulsar!(seguir);
    await vi.waitFor(() => expect(atras).toHaveBeenCalledWith('/ajustes'));
    expect(seguir).not.toHaveBeenCalled();
  });
});
