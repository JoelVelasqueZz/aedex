import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Sesion } from '../../core/sesion';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

@Component({
  selector: 'app-sin-acceso',
  imports: [Logo, PieDemo, RouterLink],
  template: `
    <a class="marca" routerLink="/" aria-label="AEDEX, ir al inicio"><app-logo />AEDEX</a>
    <main>
      <h1>{{ ciudadania ? 'Tu cuenta se usa en la app' : 'Sin acceso' }}</h1>
      @if (supervisa) {
        <p>Usuarios es solo para administración. El resto del panel sigue disponible con tu cuenta.</p>
        <a class="principal" routerLink="/">Volver al Resumen</a>
      } @else {
        @if (ciudadania) {
          <p>Entraste con una cuenta de ciudadanía. Con ella puedes reportar criaderos y ver tus reportes en la app AEDEX del teléfono.</p>
          <p>Este panel web es para supervisión y administración.</p>
        } @else {
          <p>Este panel web es para supervisión y administración. Si tu cuenta es de ciudadanía o de campo, úsala en la app AEDEX del teléfono.</p>
        }
        <p class="acciones">
          <a class="principal" routerLink="/">Volver al inicio</a>
          <a routerLink="/login">Entrar con otra cuenta</a>
        </p>
      }
    </main>
    <app-pie-demo />
  `,
  host: { class: 'lectura-publica' },
  styles: `
    main { align-self: center; }
    .acciones { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-3) var(--espacio-5); }
    main a { display: inline-flex; align-items: center; min-height: var(--control); }
    .acciones, main > a { margin-top: var(--espacio-4); }
  `,
})
export class SinAcceso {
  private readonly sesion = inject(Sesion);
  /** Supervisión sí usa el panel: solo Usuarios le queda fuera. */
  protected readonly supervisa = this.sesion.usuario()?.rol === 'SUPERVISOR';
  protected readonly ciudadania = this.sesion.rechazado() === 'CIUDADANO';
}
