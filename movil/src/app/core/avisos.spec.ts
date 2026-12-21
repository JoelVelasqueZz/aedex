import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { AvisoLocal, Avisos, recortar } from './avisos';

const aviso = (i: number): AvisoLocal => ({ id: String(i), tono: 'info', titulo: `t${i}`, texto: '', fecha: new Date(2026, 11, 1, 0, i).toISOString(), leido: false });

describe('Avisos', () => {
  beforeEach(async () => {
    await Preferences.remove({ key: 'avisos' });
  });

  it('agrega arriba, cuenta los no leídos y los marca al abrir la bandeja', async () => {
    const avisos = TestBed.inject(Avisos);
    await avisos.agregar({ tono: 'ok', titulo: 'Primero', texto: '' }, new Date(2026, 11, 1, 10, 0));
    await avisos.agregar({ tono: 'alerta', titulo: 'Segundo', texto: '' }, new Date(2026, 11, 1, 11, 0));
    expect(avisos.lista().map((a) => a.titulo)).toEqual(['Segundo', 'Primero']);
    expect(avisos.sinLeer()).toBe(2);
    await avisos.marcarLeidos();
    expect(avisos.sinLeer()).toBe(0);
  });

  it('se recuerdan al reiniciar y los datos dañados se ignoran', async () => {
    const a = TestBed.inject(Avisos);
    await a.agregar({ tono: 'ok', titulo: 'Guardado', texto: 'x' });
    TestBed.resetTestingModule();
    const b = TestBed.inject(Avisos);
    await b.cargar();
    expect(b.lista().map((x) => x.titulo)).toEqual(['Guardado']);

    await Preferences.set({ key: 'avisos', value: JSON.stringify([{ id: 1 }, 'x', null]) });
    await b.cargar();
    expect(b.lista()).toEqual([]);
    await Preferences.set({ key: 'avisos', value: '{roto' });
    await b.cargar();
    expect(b.lista()).toEqual([]);
  });

  it('nunca guarda más de 50 y conserva los más recientes', () => {
    const lista = recortar(Array.from({ length: 60 }, (_, i) => aviso(i)));
    expect(lista).toHaveLength(50);
    expect(lista[0].titulo).toBe('t59');
    expect(lista.at(-1)!.titulo).toBe('t10');
  });

  it('vaciar deja la bandeja sin nada', async () => {
    const avisos = TestBed.inject(Avisos);
    await avisos.agregar({ tono: 'info', titulo: 'x', texto: '' });
    await avisos.vaciar();
    expect(avisos.lista()).toEqual([]);
  });
});
