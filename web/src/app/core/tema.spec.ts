import { TestBed } from '@angular/core/testing';
import { Tema, esOscuro } from './tema';

describe('Tema', () => {
  afterEach(() => localStorage.clear());

  it('oscuro si se elige, o si es «sistema» y el sistema está en oscuro', () => {
    expect(esOscuro('oscuro', false)).toBe(true);
    expect(esOscuro('claro', true)).toBe(false);
    expect(esOscuro('sistema', true)).toBe(true);
    expect(esOscuro('sistema', false)).toBe(false);
  });

  it('aplica la clase al documento y recuerda la elección', () => {
    const tema = TestBed.inject(Tema);
    tema.elegir('oscuro');
    TestBed.tick();
    expect(document.documentElement.classList.contains('oscuro')).toBe(true);
    expect(localStorage.getItem('vt-panel-tema')).toBe('oscuro');
    tema.elegir('claro');
    TestBed.tick();
    expect(document.documentElement.classList.contains('oscuro')).toBe(false);
  });

  it('ignora un valor guardado que no existe', () => {
    localStorage.setItem('vt-panel-tema', 'fucsia');
    expect(TestBed.inject(Tema).apariencia()).toBe('sistema');
  });
});
