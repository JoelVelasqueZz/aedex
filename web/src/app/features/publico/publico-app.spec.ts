import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Config } from '../../core/config';
import { DISPOSITIVO, Dispositivo } from '../../core/dispositivo';
import { Publico } from './publico';

const APP = 'https://app.ejemplo';
const APK = '/descargas/aedex-1.1.0.apk';

describe('portada pública: instalar la app', () => {
  beforeEach(() => vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false }))));
  afterEach(() => vi.unstubAllGlobals());

  const crear = (direcciones: { appUrl?: string; apkUrl?: string }, dispositivo: Dispositivo = 'computadora') => {
    TestBed.configureTestingModule({ providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting(), { provide: DISPOSITIVO, useValue: dispositivo }] });
    const config = TestBed.inject(Config);
    config.valor = { ...config.valor, ...direcciones };
    const f = TestBed.createComponent(Publico);
    f.detectChanges();
    const portada = f.nativeElement as HTMLElement;
    return { f, portada, accesos: [...portada.querySelectorAll<HTMLElement>('header nav a, header nav button')] };
  };
  const textos = (lista: HTMLElement[]) => lista.map((x) => x.textContent!.trim());
  /** Sin salir de la página de pruebas. */
  const tocar = (x: HTMLElement) => {
    x.addEventListener('click', (e) => e.preventDefault());
    x.click();
  };

  it('la cabecera solo tiene «Instalar la app» y «Entrar»', () => {
    for (const d of ['android', 'iphone', 'computadora'] as const) {
      expect(textos(crear({ appUrl: APP, apkUrl: APK }, d).accesos)).toEqual(['Instalar la app', 'Entrar']);
      TestBed.resetTestingModule();
    }
  });

  it('Android: descarga la APK publicada y enseña los pasos, con el aviso de Play Store', () => {
    const { f, portada, accesos } = crear({ appUrl: APP, apkUrl: APK }, 'android');
    expect([accesos[0].getAttribute('href'), accesos[0].hasAttribute('download')]).toEqual([APK, true]);
    expect(portada.textContent).not.toContain('Play Store');
    tocar(accesos[0]);
    f.detectChanges();
    expect(portada.querySelectorAll('[role=dialog] li')).toHaveLength(3);
    expect(portada.querySelector('[role=dialog]')!.textContent).toContain('Play Store');
  });

  it('iPhone y iPad: abre la app con los pasos para añadirla al inicio', () => {
    const { accesos } = crear({ appUrl: `${APP}/`, apkUrl: APK }, 'iphone');
    expect(accesos[0].getAttribute('href')).toBe(`${APP}/instalar`);
    expect(accesos[0].hasAttribute('download')).toBe(false);
  });

  it('computadora: muestra un QR y se cierra', () => {
    const { f, portada, accesos } = crear({ appUrl: APP, apkUrl: APK });
    expect(portada.querySelector('app-codigo-qr')).toBeNull();
    accesos[0].click();
    f.detectChanges();
    expect(portada.querySelector('[role=dialog] app-codigo-qr path')!.getAttribute('d')!.length).toBeGreaterThan(100);
    portada.querySelector<HTMLButtonElement>('[aria-label="Cerrar detalle"]')!.click();
    f.detectChanges();
    expect(portada.querySelector('[role=dialog]')).toBeNull();
  });

  it('usarla en el navegador queda en el pie, fuera de la cabecera', () => {
    const { portada } = crear({ appUrl: APP, apkUrl: APK });
    const enlace = [...portada.querySelectorAll('footer a')].find((a) => a.textContent!.includes('sin instalar'))!;
    expect(enlace.getAttribute('href')).toBe(APP);
  });

  it('sin APK, Android recibe la app web; sin nada que instalar, no hay botón', () => {
    expect(crear({ appUrl: APP, apkUrl: '' }, 'android').accesos[0].getAttribute('href')).toBe(`${APP}/instalar`);
    TestBed.resetTestingModule();
    expect(textos(crear({ appUrl: '', apkUrl: APK }, 'iphone').accesos)).toEqual(['Entrar']);
    TestBed.resetTestingModule();
    const { portada, accesos } = crear({ appUrl: '', apkUrl: '' });
    expect(textos(accesos)).toEqual(['Entrar']);
    expect(portada.textContent).not.toMatch(/Android|sin instalar/);
  });
});
