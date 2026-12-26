import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { rutas } from '../../app.routes';
import { EliminarCuenta } from './eliminar-cuenta';

describe('página pública para eliminar la cuenta', () => {
  it('se llega sin sesión: no depende del guard del panel', () => {
    const r = rutas.find((x) => x.path === 'eliminar-cuenta');
    expect(r).toBeTruthy();
    expect(r!.canActivate).toBeUndefined();
    expect(r!.component).toBe(EliminarCuenta);
  });

  it('explica el camino en la app, qué se borra y cómo lo pide el personal, sin pedir datos', () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const f = TestBed.createComponent(EliminarCuenta);
    f.detectChanges();
    const el = f.nativeElement as HTMLElement;
    const t = el.textContent!;
    expect(t).toContain('Eliminar mi cuenta');
    expect(t).toContain('con sus fotos');
    expect(t).toContain('Pide la baja de tu cuenta');
    // Quien perdió el acceso tiene a quién escribir
    expect(t).toContain('Si no puedes entrar, escribe a velajoel2005@gmail.com');
    expect(el.querySelector('a[href="mailto:velajoel2005@gmail.com"]')).not.toBeNull();
    expect(t).toContain('elige la misma cuenta de Google');
    expect(t).not.toMatch(/provisional/i);
    expect(el.querySelectorAll('input, form, button')).toHaveLength(0);
  });
});
