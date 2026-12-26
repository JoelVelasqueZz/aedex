import { TestBed } from '@angular/core/testing';
import { Router, UrlTree, provideRouter } from '@angular/router';
import { porInstalarGuard } from '../core/guards';
import { InstalarPage } from './instalar.page';

const con = (userAgent: string, standalone = false) => {
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
  Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone });
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Version/18.1 Mobile/15E148 Safari/604.1';

describe('pasos para añadir la app a la pantalla de inicio', () => {
  beforeEach(() => TestBed.configureTestingModule({ providers: [provideRouter([])] }));
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'userAgent');
    Reflect.deleteProperty(navigator, 'standalone');
  });
  const texto = () => {
    const f = TestBed.createComponent(InstalarPage);
    f.detectChanges();
    return (f.nativeElement as HTMLElement).textContent!;
  };
  const entrar = () => TestBed.runInInjectionContext(() => porInstalarGuard({} as never, {} as never));

  it('en iPhone enseña los tres pasos de Safari', () => {
    con(IPHONE);
    expect(entrar()).toBe(true);
    expect(texto()).toMatch(/Compartir[\s\S]*Añadir a pantalla de inicio[\s\S]*Añadir/);
  });

  it('en otro navegador, el menú', () => {
    con('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/131.0 Mobile');
    expect(texto()).toContain('Instalar app');
  });

  it('abierta ya desde la pantalla de inicio, sigue a la app', () => {
    con(IPHONE, true);
    expect(TestBed.inject(Router).serializeUrl(entrar() as UrlTree)).toBe('/');
  });
});
