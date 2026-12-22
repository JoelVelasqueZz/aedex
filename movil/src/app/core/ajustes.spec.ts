import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { Ajustes, CLAVE_ESPEJO, PREDETERMINADOS, normalizar } from './ajustes';

describe('normalizar', () => {
  it('sin nada guardado usa los predeterminados', () => {
    expect(normalizar(undefined)).toEqual(PREDETERMINADOS);
    expect(normalizar('basura')).toEqual(PREDETERMINADOS);
  });

  it('se queda con lo válido y descarta lo demás', () => {
    expect(normalizar({ apariencia: 'oscuro', texto: 'enorme', reducirMovimiento: 'si', vibracion: false, envio: 'wifi' })).toEqual({
      ...PREDETERMINADOS, apariencia: 'oscuro', vibracion: false, envio: 'wifi',
    });
  });
});

describe('Ajustes', () => {
  beforeEach(() => localStorage.clear());

  it('guarda en Preferences y copia en localStorage para el arranque sin parpadeo', async () => {
    const ajustes = TestBed.inject(Ajustes);
    await ajustes.poner('apariencia', 'oscuro');
    await ajustes.poner('texto', 'grande');
    expect(ajustes.apariencia()).toBe('oscuro');
    expect(JSON.parse((await Preferences.get({ key: 'ajustes' })).value!)).toMatchObject({ apariencia: 'oscuro', texto: 'grande' });
    expect(JSON.parse(localStorage.getItem(CLAVE_ESPEJO)!)).toMatchObject({ apariencia: 'oscuro', texto: 'grande' });
  });

  it('al cargar manda Preferences y corrige el espejo', async () => {
    localStorage.setItem(CLAVE_ESPEJO, JSON.stringify({ apariencia: 'claro' }));
    await Preferences.set({ key: 'ajustes', value: JSON.stringify({ apariencia: 'oscuro', envio: 'wifi' }) });
    const ajustes = TestBed.inject(Ajustes);
    expect(ajustes.apariencia()).toBe('claro'); // lo que ya pintó el script
    await ajustes.cargar();
    expect(ajustes.apariencia()).toBe('oscuro');
    expect(ajustes.envio()).toBe('wifi');
    expect(JSON.parse(localStorage.getItem(CLAVE_ESPEJO)!).apariencia).toBe('oscuro');
  });

  it('un valor guardado dañado vuelve a los predeterminados', async () => {
    await Preferences.set({ key: 'ajustes', value: '{roto' });
    const ajustes = TestBed.inject(Ajustes);
    await ajustes.cargar();
    expect(ajustes.apariencia()).toBe('sistema');
  });
});

describe('normalizar: contraste y tamaño muy grande', () => {
  it('acepta «muy-grande» y el alto contraste, y descarta lo que no es booleano', () => {
    expect(normalizar({ texto: 'muy-grande', contraste: true })).toMatchObject({ texto: 'muy-grande', contraste: true });
    expect(normalizar({ contraste: 'sí' }).contraste).toBe(false);
  });
});
