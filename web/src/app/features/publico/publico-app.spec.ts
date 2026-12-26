import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Config } from '../../core/config';
import { Publico } from './publico';

describe('portada pública: enlace a la app', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }))));
  afterEach(() => vi.unstubAllGlobals());

  const enlace = (appUrl: string) => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    const config = TestBed.inject(Config);
    config.valor = { ...config.valor, appUrl };
    const f = TestBed.createComponent(Publico);
    f.detectChanges();
    return [...(f.nativeElement as HTMLElement).querySelectorAll('a')].find((a) => a.textContent!.trim() === 'Abrir la app');
  };

  it('con la dirección configurada, lleva a la app', () => {
    expect(enlace('https://app.ejemplo')!.getAttribute('href')).toBe('https://app.ejemplo');
  });

  it('sin dirección, no hay enlace', () => {
    expect(enlace('')).toBeUndefined();
  });
});
