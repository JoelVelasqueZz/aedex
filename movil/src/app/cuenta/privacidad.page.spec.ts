import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Permisos } from '../core/permisos';
import { Sesion } from '../core/sesion';
import { PrivacidadPage } from './privacidad.page';

const texto = (rol?: string, nativo = false) => {
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: Permisos, useValue: { nativo } }, { provide: Sesion, useValue: { usuario: () => (rol ? { rol } : null) } }],
  });
  const f = TestBed.createComponent(PrivacidadPage);
  f.detectChanges();
  return (f.nativeElement as HTMLElement).textContent!;
};

describe('privacidad en la app', () => {
  it.each([['CIUDADANO'], [undefined]])('a %s le explica la foto del reporte, desde cuándo vale el aviso y a quién escribir', (rol) => {
    const t = texto(rol);
    expect(t).toContain('Vigente desde el');
    expect(t).not.toMatch(/provisional|borrador para/i);
    expect(t).toContain('escribe a velajoel2005@gmail.com');
    expect(t).toContain('Si entras con Google');
    expect(t).toContain('La foto de tu reporte');
    expect(t).toContain('nunca se usará en ningún lugar público');
    expect(t).not.toMatch(/LOPDP|cumpl|artículo/i);
  });

  it.each(['CIUDADANO', 'TECNICO'])('a %s le dice la verdad sobre el cifrado en cada plataforma', (rol) => {
    const android = texto(rol, true);
    expect(android).toContain('Tu sesión se guarda cifrada con las claves seguras de Android');
    expect(android).toMatch(/sin enviar se guardan sin cifrar/);
    TestBed.resetTestingModule();
    const navegador = texto(rol);
    expect(navegador).toContain('Tu sesión se guarda en este navegador, sin cifrar');
    expect(navegador).not.toContain('sesión se guarda cifrada');
  });

  it('al personal de campo no le muestra el texto de quien reporta', () => {
    expect(texto('TECNICO')).not.toContain('La foto de tu reporte');
  });
});
