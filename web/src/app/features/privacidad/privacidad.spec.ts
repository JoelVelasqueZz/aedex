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

  it('se declara provisional, explica la foto del reporte y no afirma cumplimiento legal', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(Privacidad);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const t = el.textContent!;
    expect(t).toContain('Versión provisional');
    expect(t).toContain('equipo técnico y de supervisión');
    expect(t).toContain('No publicar mi foto');
    expect(t).not.toMatch(/LOPDP|cumpl|ley|artículo/i);
    expect(el.querySelectorAll('input, form, button')).toHaveLength(0);
  });
});
