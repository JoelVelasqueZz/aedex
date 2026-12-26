import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Config } from '../../core/config';
import { DISPOSITIVO, Dispositivo, IR_A } from '../../core/dispositivo';
import { Instalar } from './instalar';

describe('/instalar, lo que abre el QR', () => {
  const crear = (dispositivo: Dispositivo, direcciones = { appUrl: 'https://app.ejemplo', apkUrl: '/descargas/aedex.apk' }) => {
    const irA = vi.fn();
    TestBed.configureTestingModule({ providers: [provideRouter([]), { provide: DISPOSITIVO, useValue: dispositivo }, { provide: IR_A, useValue: irA }] });
    Object.assign(TestBed.inject(Config), { valor: { ...TestBed.inject(Config).valor, ...direcciones } });
    const f = TestBed.createComponent(Instalar);
    f.detectChanges();
    return { irA, el: f.nativeElement as HTMLElement };
  };

  it('Android: empieza la descarga y deja el botón por si se bloquea', () => {
    const { irA, el } = crear('android');
    expect(irA).toHaveBeenCalledExactlyOnceWith('/descargas/aedex.apk');
    expect(el.querySelector('a.principal')!.getAttribute('href')).toBe('/descargas/aedex.apk');
    expect(el.querySelectorAll('li')).toHaveLength(3);
  });

  it('iPhone: abre la app con los pasos', () => {
    const { irA, el } = crear('iphone');
    expect(irA).toHaveBeenCalledExactlyOnceWith('https://app.ejemplo/instalar');
    expect(el.querySelector('a.principal')!.textContent).toContain('Abrir la app');
  });

  it('computadora: no abre nada, muestra el QR', () => {
    const { irA, el } = crear('computadora');
    expect(irA).not.toHaveBeenCalled();
    expect(el.querySelector('app-codigo-qr')).not.toBeNull();
  });

  it('sin nada publicado para ese celular, lo dice', () => {
    const { irA, el } = crear('iphone', { appUrl: '', apkUrl: '/descargas/aedex.apk' });
    expect(irA).not.toHaveBeenCalled();
    expect(el.textContent).toContain('todavía no está disponible');
  });
});
