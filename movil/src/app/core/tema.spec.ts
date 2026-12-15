import { TestBed } from '@angular/core/testing';
import { Ajustes } from './ajustes';
import { CLASES, Tema, visual } from './tema';

const normal = { apariencia: 'sistema', texto: 'normal', reducirMovimiento: null } as const;

describe('visual', () => {
  it('Sistema sigue al teléfono; Claro y Oscuro lo ignoran', () => {
    expect(visual(normal, { oscuro: true, quieto: false }).oscuro).toBe(true);
    expect(visual(normal, { oscuro: false, quieto: false }).oscuro).toBe(false);
    expect(visual({ ...normal, apariencia: 'claro' }, { oscuro: true, quieto: false }).oscuro).toBe(false);
    expect(visual({ ...normal, apariencia: 'oscuro' }, { oscuro: false, quieto: false }).oscuro).toBe(true);
  });

  it('reducir animaciones respeta el sistema mientras no se elija', () => {
    expect(visual(normal, { oscuro: false, quieto: true }).sinMovimiento).toBe(true);
    expect(visual({ ...normal, reducirMovimiento: false }, { oscuro: false, quieto: true }).sinMovimiento).toBe(false);
    expect(visual({ ...normal, reducirMovimiento: true }, { oscuro: false, quieto: false }).sinMovimiento).toBe(true);
  });

  it('texto grande', () => expect(visual({ ...normal, texto: 'grande' }, { oscuro: false, quieto: false }).grande).toBe(true));
});

describe('Tema', () => {
  const raiz = document.documentElement;
  let sistemaOscuro = false;
  const oyentes: (() => void)[] = [];

  beforeEach(() => {
    localStorage.clear();
    raiz.className = '';
    sistemaOscuro = false;
    oyentes.length = 0;
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (q: string) =>
        ({
          get matches() {
            return q.includes('dark') ? sistemaOscuro : false;
          },
          addEventListener: (_: string, f: () => void) => oyentes.push(f),
        }) as unknown as MediaQueryList,
    );
  });
  afterEach(() => vi.restoreAllMocks());

  it('pone y quita las clases del documento al cambiar los ajustes', async () => {
    TestBed.inject(Tema);
    const ajustes = TestBed.inject(Ajustes);
    TestBed.tick();
    expect(raiz.classList.contains(CLASES.oscuro)).toBe(false);

    await ajustes.poner('apariencia', 'oscuro');
    await ajustes.poner('texto', 'grande');
    await ajustes.poner('reducirMovimiento', true);
    TestBed.tick();
    expect([...raiz.classList].sort()).toEqual([CLASES.oscuro, CLASES.grande, CLASES.sinMovimiento].sort());

    await ajustes.poner('apariencia', 'claro');
    TestBed.tick();
    expect(raiz.classList.contains(CLASES.oscuro)).toBe(false);
  });

  it('en «Sistema» sigue el cambio del teléfono sin reiniciar', () => {
    TestBed.inject(Tema);
    TestBed.tick();
    expect(raiz.classList.contains(CLASES.oscuro)).toBe(false);
    sistemaOscuro = true;
    oyentes.forEach((f) => f());
    TestBed.tick();
    expect(raiz.classList.contains(CLASES.oscuro)).toBe(true);
  });
});
