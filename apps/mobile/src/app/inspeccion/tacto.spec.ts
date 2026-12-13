import { activarTacto, motor, vibrarExito, vibrarLectura } from './tacto';

describe('tacto', () => {
  afterEach(() => {
    activarTacto(true);
    vi.restoreAllMocks();
  });

  it('vibra solo con el interruptor encendido', async () => {
    const impacto = vi.spyOn(motor, 'impacto').mockResolvedValue();
    const aviso = vi.spyOn(motor, 'aviso').mockResolvedValue();
    await vibrarLectura();
    expect(impacto).toHaveBeenCalledTimes(1);
    activarTacto(false);
    await vibrarLectura();
    await vibrarExito();
    expect(impacto).toHaveBeenCalledTimes(1);
    expect(aviso).not.toHaveBeenCalled();
  });
});
