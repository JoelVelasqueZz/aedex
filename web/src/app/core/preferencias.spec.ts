import { TestBed } from '@angular/core/testing';
import { POR_DEFECTO, Preferencias, leer } from './preferencias';

describe('Preferencias', () => {
  afterEach(() => {
    localStorage.clear();
    document.documentElement.className = '';
  });
  const raiz = () => document.documentElement.classList;

  it('sin nada guardado usa los valores de siempre, con el sonido apagado', () => {
    const p = TestBed.inject(Preferencias).valor();
    expect(p).toEqual(POR_DEFECTO);
    expect(p.sonido).toBe(false);
    expect(p.capas).toEqual({ barrios: true, focos: true, ovitrampas: true, viviendas: false });
  });

  it('guarda los cambios, aplica las clases y se recuperan', () => {
    const servicio = TestBed.inject(Preferencias);
    servicio.cambiar({ texto: 'grande', densidad: 'compacta', sinAnimaciones: true });
    TestBed.tick();
    expect(raiz().contains('texto-grande')).toBe(true);
    expect(raiz().contains('compacta')).toBe(true);
    expect(raiz().contains('sin-animaciones')).toBe(true);
    expect(leer(localStorage.getItem('vt-panel-preferencias')).texto).toBe('grande');
  });

  it.each(['no es json', '7', 'null'])('ignora un guardado ilegible (%s)', (crudo) => {
    expect(leer(crudo)).toEqual(POR_DEFECTO);
  });

  it('el 3D empieza en automático, y un valor desconocido vuelve a él', () => {
    expect(POR_DEFECTO.graficos).toBe('auto');
    expect(leer(JSON.stringify({ graficos: 'ligero' })).graficos).toBe('ligero');
    expect(leer(JSON.stringify({ graficos: 'ultra', avisoGraficos: 'sí' }))).toMatchObject({ graficos: 'auto', avisoGraficos: false });
    // Lo guardado antes de que existiera la opción
    expect(leer(JSON.stringify({ texto: 'grande' }))).toMatchObject({ texto: 'grande', graficos: 'auto' });
  });

  it('descarta valores y claves que no existen', () => {
    const p = leer(JSON.stringify({ texto: 'enorme', distancia: 'km', token: 'abc', severidades: ['ALTA', 'X'], capas: { focos: false, otra: true } }));
    expect(p.texto).toBe('normal');
    expect(p.distancia).toBe('km');
    expect(p.severidades).toEqual(['ALTA']);
    expect(p.capas).toEqual({ ...POR_DEFECTO.capas, focos: false });
    expect(p).not.toHaveProperty('token');
  });
});
