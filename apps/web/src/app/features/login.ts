import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Sesion } from '../core/sesion';

/** Solo rutas internas: evita que ?volver= lleve a otro sitio. */
export const destinoSeguro = (volver?: string) => (volver?.startsWith('/') && !volver.startsWith('//') ? volver : '/');

@Component({
  selector: 'app-login',
  template: `
    <div class="portada">
      <h1>VectorTrack El Oro</h1>
      <p>Vigilancia de criaderos del mosquito transmisor del dengue: ovitrampas, puntos críticos y viviendas.</p>
    </div>
    <main class="acceso">
      <form (submit)="entrar($event, email.value, clave.value)" novalidate>
        <h2>Entrar al panel</h2>
        <p class="suave">Para supervisión y administración.</p>
        <label for="email">Correo</label>
        <input #email id="email" type="email" autocomplete="username" required />
        <label for="password">Contraseña</label>
        <input #clave id="password" type="password" autocomplete="current-password" required />
        @if (error()) {
          <p class="aviso error" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="principal" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
      </form>
    </main>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); min-height: 100dvh; }
    .portada { background: var(--barra); color: #fff; padding: 48px; display: flex; flex-direction: column; justify-content: flex-end; }
    .portada h1 { font-size: 2.5rem; line-height: 1.1; margin: 0 0 16px; }
    .portada p { max-width: 38ch; margin: 0; color: #cfe9e5; }
    .acceso { display: grid; place-content: center; padding: 24px; }
    form { width: min(360px, 100vw - 48px); display: flex; flex-direction: column; gap: 8px; }
    h2 { margin: 0; }
    .suave { margin: 0 0 16px; }
    label { margin-top: 8px; }
    button { margin-top: 16px; }
    @media (max-width: 800px) {
      :host { grid-template-columns: 1fr; grid-template-rows: auto 1fr; }
      .portada { padding: 24px; }
      .portada h1 { font-size: 1.75rem; }
      .acceso { align-content: start; justify-content: center; padding-top: 32px; }
    }
  `,
})
export class Login {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  /** Ruta a la que volver (?volver=). */
  readonly volver = input<string>();
  protected readonly error = signal('');
  protected readonly enviando = signal(false);

  async entrar(evento: Event, email: string, password: string): Promise<void> {
    evento.preventDefault();
    if (!email.trim() || !password) return this.error.set('Escribe tu correo y tu contraseña.');
    this.error.set('');
    this.enviando.set(true);
    try {
      const permitido = await this.sesion.entrar(email.trim(), password);
      await this.router.navigateByUrl(permitido ? destinoSeguro(this.volver()) : '/sin-acceso');
    } catch (e) {
      const estado = (e as HttpErrorResponse).status;
      this.error.set(
        estado === 401 || estado === 400
          ? 'Correo o contraseña incorrectos.'
          : estado === 429
            ? 'Demasiados intentos. Espera un minuto y vuelve a probar.'
            : 'No se pudo conectar con el servidor. Comprueba que el gateway esté en marcha.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
