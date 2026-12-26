import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Config } from '../../core/config';
import { Publico } from './publico';

describe('portada pública: enlaces a la app', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }))));
  afterEach(() => vi.unstubAllGlobals());

  const crear = (direcciones: { appUrl?: string; apkUrl?: string }) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const config = TestBed.inject(Config);
    config.valor = { ...config.valor, ...direcciones };
    const f = TestBed.createComponent(Publico);
    f.detectChanges();
    return f.nativeElement as HTMLElement;
  };
  const enlace = (portada: HTMLElement, texto: string) => [...portada.querySelectorAll('a')].find((a) => a.textContent!.trim() === texto);

  it('con la dirección configurada, lleva a la app', () => {
    expect(enlace(crear({ appUrl: 'https://app.ejemplo' }), 'Abrir la app')!.getAttribute('href')).toBe('https://app.ejemplo');
  });

  it('sin dirección, no hay enlace', () => {
    expect(enlace(crear({ appUrl: '' }), 'Abrir la app')).toBeUndefined();
  });

  it('con la APK publicada, la ofrece y avisa de que no viene de Play Store', () => {
    const portada = crear({ apkUrl: '/descargas/aedex-1.1.0.apk' });
    expect(enlace(portada, 'Descargar para Android')!.getAttribute('href')).toBe('/descargas/aedex-1.1.0.apk');
    expect(portada.textContent).toContain('Play Store');
  });

  it('sin APK publicada, no la menciona', () => {
    const portada = crear({ appUrl: 'https://app.ejemplo', apkUrl: '' });
    expect(enlace(portada, 'Descargar para Android')).toBeUndefined();
    expect(portada.textContent).not.toContain('Android');
  });
});
