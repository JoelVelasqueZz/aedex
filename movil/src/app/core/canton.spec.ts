import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { CANTONES, CantonServicio, esCanton, interpretarCanton, textoCanton } from './canton';

describe('cantones', () => {
  it('son los 14 de El Oro', () => {
    expect(CANTONES).toHaveLength(14);
    expect(CANTONES).toContain('Marcabelí');
    expect(esCanton('Machala')).toBe(true);
    expect(esCanton('Guayaquil')).toBe(false);
    expect(esCanton(undefined)).toBe(false);
  });

  it('interpreta la respuesta de epi-service y trata lo raro como «sin lecturas suficientes»', () => {
    const ok = interpretarCanton({ tendencia: 'SUBE', lecturas: { anterior: 9, actual: 12 }, origen: 'SIMULADO', motivo: null }, 'Machala');
    expect(ok).toEqual({ canton: 'Machala', tendencia: 'SUBE', lecturas: 12, origen: 'SIMULADO' });
    const poco = interpretarCanton({ tendencia: null, motivo: 'POCAS_LECTURAS', lecturas: { anterior: 2, actual: 3 }, origen: null }, 'Pasaje');
    expect(poco.tendencia).toBeNull();
    for (const basura of [null, undefined, 'x', { tendencia: 'MUCHO' }]) expect(interpretarCanton(basura, 'Pasaje').tendencia).toBeNull();
  });

  it('las frases hablan de huevos de ovitrampa, nunca de casos ni de personas', () => {
    const f = (tendencia: 'SUBE' | 'BAJA' | 'ESTABLE' | null) => textoCanton({ canton: 'Machala', tendencia, lecturas: 10, origen: 'SIMULADO' });
    expect(f('SUBE')).toBe('Las ovitrampas de Machala recogieron más huevos que la semana pasada.');
    expect(f('BAJA')).toBe('Las ovitrampas de Machala recogieron menos huevos que la semana pasada.');
    expect(f('ESTABLE')).toBe('Las ovitrampas de Machala recogieron cerca de lo mismo que la semana pasada.');
    expect(f(null)).toBe('Aún no hay lecturas suficientes de ovitrampas en Machala para comparar con la semana pasada.');
  });
});

describe('CantonServicio', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  it('recuerda el cantón elegido en el teléfono y descarta uno que no existe', async () => {
    const s = TestBed.inject(CantonServicio);
    await s.cargar();
    expect(s.elegido()).toBeNull();
    await s.elegir('Pasaje');
    const otro = TestBed.inject(CantonServicio);
    await otro.cargar();
    expect(otro.elegido()).toBe('Pasaje');
    localStorage.setItem('CapacitorStorage.canton', 'Atlantis');
    await otro.cargar();
    expect(otro.elegido()).toBeNull();
    await s.elegir(null);
    expect(localStorage.getItem('CapacitorStorage.canton')).toBeNull();
  });

  it('pide la tendencia por cantón, sin enviar nada de la persona', async () => {
    const s = TestBed.inject(CantonServicio);
    const p = s.resumen('Marcabelí');
    const peticion = TestBed.inject(HttpTestingController).expectOne('/api/epi/canton/semana?canton=Marcabel%C3%AD');
    expect(peticion.request.body).toBeNull();
    peticion.flush({ tendencia: 'BAJA', lecturas: { anterior: 11, actual: 9 }, origen: 'MIXTO' });
    expect(await p).toEqual({ canton: 'Marcabelí', tendencia: 'BAJA', lecturas: 9, origen: 'MIXTO' });
  });
});
