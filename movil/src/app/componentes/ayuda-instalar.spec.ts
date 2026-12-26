import { TestBed } from '@angular/core/testing';
import { VersionWeb } from '../core/version-web';
import { esIOS, instalada } from '../core/plataforma-web';
import { AyudaInstalar } from './ayuda-instalar';

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

function con(userAgent: string, standalone = false): void {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
}

function texto(activa: boolean): string {
  TestBed.configureTestingModule({ providers: [{ provide: VersionWeb, useValue: { activa } }] });
  const fixture = TestBed.createComponent(AyudaInstalar);
  fixture.detectChanges();
  return (fixture.nativeElement as HTMLElement).textContent!.trim();
}

describe('ayuda para añadir a la pantalla de inicio', () => {
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent');
    Reflect.deleteProperty(navigator, 'standalone');
  });

  it('en Safari de iPhone dice cómo y avisa de que los datos no pasan', () => {
    con(IPHONE);
    expect(texto(true)).toContain('Compartir');
  });

  it('no sale ya instalada', () => {
    con(IPHONE, true);
    expect(instalada()).toBe(true);
    expect(texto(true)).toBe('');
  });

  it('no sale en la APK ni en desarrollo', () => {
    con(IPHONE);
    expect(texto(false)).toBe('');
  });

  it('distingue iPhone e iPad de Android y de un Mac', () => {
    const nav = (userAgent: string, maxTouchPoints = 0) => ({ userAgent, maxTouchPoints }) as Navigator;
    expect(esIOS(nav(IPHONE))).toBe(true);
    expect(esIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5))).toBe(true);
    expect(esIOS(nav('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)'))).toBe(false);
    expect(esIOS(nav('Mozilla/5.0 (Linux; Android 16; Pixel 9)', 5))).toBe(false);
  });
});
