import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AvisoGraficos } from '../ui/aviso-graficos';
import { Graficos } from './graficos';
import { Preferencias } from './preferencias';

describe('Aviso de que el 3D va lento', () => {
  let vista: ComponentFixture<AvisoGraficos>;
  const el = () => vista.nativeElement as HTMLElement;
  const boton = (t: string) => [...el().querySelectorAll('button')].find((b) => b.textContent!.includes(t))!;
  const modo = () => TestBed.inject(Preferencias).valor().graficos;
  const avisar = async () => {
    TestBed.inject(Graficos).avisar();
    await vista.whenStable();
  };
  beforeEach(async () => {
    vista = TestBed.createComponent(AvisoGraficos);
    await vista.whenStable();
  });
  afterEach(() => localStorage.clear());

  it('pregunta sin cambiar nada por su cuenta', async () => {
    expect(el().querySelector('[aria-live]')!.textContent!.trim()).toBe('');
    await avisar();
    expect(el().querySelector('[aria-live]')!.textContent).toContain('El 3D va lento en este equipo');
    expect(modo()).toBe('auto');
  });

  it('«Usar modo ligero» lo guarda y se lo dice a quien muestra el 3D', async () => {
    const quitar = vi.fn();
    vista.componentInstance.ligero.subscribe(quitar);
    await avisar();
    boton('Usar modo ligero').click();
    await vista.whenStable();
    expect(modo()).toBe('ligero');
    expect(quitar).toHaveBeenCalledTimes(1);
    expect(el().textContent).not.toContain('va lento');
  });

  it('«Seguir así» no cambia el modo, y no se vuelve a preguntar ni al recargar', async () => {
    await avisar();
    boton('Seguir así').click();
    await vista.whenStable();
    expect(modo()).toBe('auto');
    await avisar();
    expect(el().textContent).not.toContain('va lento');
    expect(JSON.parse(localStorage.getItem('vt-panel-preferencias')!).avisoGraficos).toBe(true);
  });

  it.each(['alta', 'ligero'] as const)('con %s elegido a mano no se avisa', async (graficos) => {
    TestBed.inject(Preferencias).cambiar({ graficos });
    await avisar();
    expect(el().textContent).not.toContain('va lento');
  });
});
