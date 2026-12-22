import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Sesion } from '../core/sesion';
import { PrivacidadPage } from './privacidad.page';

const texto = (rol?: string) => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: Sesion, useValue: { usuario: () => (rol ? { rol } : null) } }],
  });
  const f = TestBed.createComponent(PrivacidadPage);
  f.detectChanges();
  return (f.nativeElement as HTMLElement).textContent!;
};

describe('privacidad en la app', () => {
  it.each([['CIUDADANO'], [undefined]])('a %s le explica la foto del reporte y se declara provisional', (rol) => {
    const t = texto(rol);
    expect(t).toContain('Versión provisional');
    expect(t).toContain('La foto de tu reporte');
    expect(t).toContain('nunca se usará en ningún lugar público');
    expect(t).not.toMatch(/LOPDP|cumpl|artículo/i);
  });

  it('al personal de campo no le muestra el texto de quien reporta', () => {
    expect(texto('TECNICO')).not.toContain('La foto de tu reporte');
  });
});
