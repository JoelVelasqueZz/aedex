import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

@Component({
  selector: 'app-sin-acceso',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/login" aria-label="AEDEX, ir a la entrada"><app-logo />AEDEX</a>
    <main>
      <h1>Sin acceso</h1>
      @if (supervisa) {
        <p>Usuarios es solo para administración. El resto del panel sigue disponible con tu cuenta.</p>
        <a class="principal" routerLink="/">Volver al Resumen</a>
      } @else {
        <p>Tu rol no puede usar esta parte del panel, que es para supervisión y administración. Las inspecciones de campo se hacen en la app móvil.</p>
        <a class="principal" routerLink="/login">Entrar con otra cuenta</a>
      }
    </main>
    <app-pie-demo />
  `,
  host: { class: 'lectura-publica' },
  styles: `main { align-self: center; } a.principal { margin-top: var(--espacio-4); }`,
})
export class SinAcceso {
  /** Supervisión sí usa el panel: solo Usuarios le queda fuera. */
  protected readonly supervisa = inject(Sesion).usuario()?.rol === 'SUPERVISOR';
}
