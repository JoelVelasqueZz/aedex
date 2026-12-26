import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { rutas } from '../../app.routes';
import { Privacidad } from './privacidad';

describe('página pública de privacidad', () => {
  it('se llega sin sesión: no depende del guard del panel', () => {
    const r = rutas.find((x) => x.path === 'privacidad');
    expect(r?.component).toBe(Privacidad);
    expect(r!.canActivate).toBeUndefined();
  });

  it('dice desde cuándo vale y a quién escribir, explica la foto del reporte y no afirma cumplimiento legal', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(Privacidad);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const t = el.textContent!;
    expect(t).toContain('Vigente desde el');
    expect(t).not.toMatch(/provisional|borrador/i);
    expect(el.querySelector('a[href="mailto:velajoel2005@gmail.com"]')).not.toBeNull();
    expect(t).toContain('equipo técnico y de supervisión');
    expect(t).toContain('No publicar mi foto');
    expect(t).not.toMatch(/LOPDP|cumpl|ley|artículo/i);
    expect(el.querySelectorAll('input, form, button')).toHaveLength(0);
  });

  it('cuenta los datos de Google, los plazos, quién más interviene y cómo borrar', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(Privacidad);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const t = el.textContent!;
    for (const x of [
      'Si entras con Google: tu nombre, tu correo y un identificador', '90 días', '2 días', '365 días', '14 días', 'dirección IP',
      'Microsoft Azure', 'Stadia Maps', 'Anular uno', 'Borrarlos todos', '«Eliminar mi cuenta»', 'no borra tu cuenta de AEDEX',
    ]) expect(t).toContain(x);
    expect(el.querySelector('a[href="https://myaccount.google.com/linkedapps"]')).not.toBeNull();
    // Cada dato dice para qué y cuánto tiempo
    expect(t.match(/Cuánto tiempo:/g)).toHaveLength(el.querySelectorAll('.dato').length);
  });
});
