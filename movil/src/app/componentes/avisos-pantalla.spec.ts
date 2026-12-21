import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Preferences } from '@capacitor/preferences';
import { ConfigMovilServicio } from '../core/config-movil';
import { Bloqueo } from './bloqueo';
import { camaraNegada } from './permiso-denegado';

describe('Bloqueo', () => {
  beforeEach(async () => {
    await Preferences.remove({ key: 'config-movil' });
    TestBed.configureTestingModule({ providers: [provideHttpClient(), provideHttpClientTesting()] });
  });

  const pintar = () => {
    const f = TestBed.createComponent(Bloqueo);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };

  it('por defecto no tapa nada', () => {
    expect(pintar().querySelector('.ui-bloqueo')).toBeNull();
  });

  it('«Actualización requerida» dice que lo no enviado sigue guardado', async () => {
    await Preferences.set({ key: 'config-movil', value: JSON.stringify({ versionMinima: '99.0.0' }) });
    await TestBed.inject(ConfigMovilServicio).cargar();
    const texto = pintar().querySelector('.ui-bloqueo')!.textContent!;
    expect(texto).toContain('Hace falta actualizar la app');
    expect(texto).toContain('sigue guardado en tu teléfono');
  });

  it('«Mantenimiento» muestra el mensaje del servidor y la hora', async () => {
    await Preferences.set({
      key: 'config-movil',
      value: JSON.stringify({ mantenimiento: { activo: true, mensaje: 'Actualizamos los datos.', hasta: '2026-12-20T22:30:00' } }),
    });
    await TestBed.inject(ConfigMovilServicio).cargar();
    const texto = pintar().querySelector('.ui-bloqueo')!.textContent!;
    expect(texto).toContain('Estamos en mantenimiento');
    expect(texto).toContain('Actualizamos los datos.');
    expect(texto).toContain('22:30');
  });
});

describe('camaraNegada', () => {
  it('reconoce el permiso negado del navegador y del plugin, y nada más', () => {
    expect(camaraNegada({ name: 'NotAllowedError' })).toBe(true);
    expect(camaraNegada(new Error('User denied camera permission'))).toBe(true);
    expect(camaraNegada({ name: 'NotFoundError' })).toBe(false);
    expect(camaraNegada(new Error('Tardó demasiado'))).toBe(false);
    expect(camaraNegada(null)).toBe(false);
  });
});
