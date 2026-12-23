import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { DatosLocales } from '../core/datos-locales';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { UiBanner, UiBoton, UiCampo } from '../ui';
import { UiLogo } from '../ui/logo';

@Component({
  selector: 'app-login',
  imports: [Aviso, FormsModule, RouterLink, IonContent, UiBanner, UiBoton, UiCampo, UiLogo],
  styles: `
    h1, p { margin: 0; }
    .entrada { position: relative; display: flex; flex-direction: column; gap: var(--espacio-5); min-height: 100%;
      padding: calc(var(--espacio-7) + var(--espacio-5)) var(--espacio-5) var(--espacio-5); }
    .marca { display: grid; justify-items: start; gap: var(--espacio-2); margin-bottom: var(--espacio-4); }
    .marca ui-logo { width: 56px; height: 56px; color: var(--titulo); }
    .marca h1 { font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    .marca p { font-size: var(--letra-subtitulo); color: var(--suave); }
    form { display: grid; gap: var(--espacio-4); }
    form > :last-child { justify-self: center; }
    .pie { margin-top: auto; font-size: var(--letra-texto); text-align: center; }
  `,
  template: `
    @if (error()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="entrada ui-bienvenida">
        <div class="ui-curvas" aria-hidden="true"></div>
        <header class="marca">
          <ui-logo />
          <h1>AEDEX</h1>
          <p>Vigilancia del dengue en El Oro</p>
        </header>
        @if (desactivada() !== null) {
          <ui-banner tono="error" titulo="Tu cuenta está desactivada">
            Habla con administración.
            @if (desactivada(); as n) {
              Hay {{ n }} {{ n === 1 ? 'registro sin enviar guardado' : 'registros sin enviar guardados' }} en este teléfono.
              No desinstales la app ni borres sus datos.
            }
          </ui-banner>
        } @else if (sesion.expirada()) {
          <ui-banner tono="alerta" [titulo]="sesion.cambiada() ? 'Tu cuenta cambió' : 'Tu sesión terminó'">Entra de nuevo. Lo que no se envió sigue guardado en este teléfono.</ui-banner>
        }
          <form (ngSubmit)="entrar()">
            <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [error]="errorCorreo()" [(valor)]="email" />
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [error]="errorClave()" [(valor)]="password" />
            <button uiBoton principal type="submit" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
            <button uiBoton variante="texto" type="button" routerLink="/registro">Crear cuenta</button>
          </form>
        <p class="pie"><a routerLink="/privacidad">Aviso de privacidad</a></p>
      </div>
    </ion-content>
  `,
})
export class LoginPage {
  readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly datos = inject(DatosLocales);
  email = '';
  password = '';
  readonly enviando = signal(false);
  /** Lo que no es de un campo: conexión o servidor. */
  readonly error = signal('');
  readonly errorCorreo = signal('');
  readonly errorClave = signal('');
  /** Cuántos registros hay sin enviar en el teléfono, si el servidor dijo que la cuenta está desactivada. */
  readonly desactivada = signal<number | null>(null);

  async entrar(): Promise<void> {
    this.error.set('');
    this.errorCorreo.set(this.email ? '' : 'Escribe tu correo.');
    this.errorClave.set(this.password ? '' : 'Escribe tu contraseña.');
    if (!this.email || !this.password) return;
    this.enviando.set(true);
    this.desactivada.set(null);
    try {
      await this.sesion.entrar(this.email.trim(), this.password);
      this.password = '';
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } catch (e) {
      const estado = e instanceof HttpErrorResponse ? e.status : 0;
      // Solo pasa con la contraseña correcta. La cola no se toca: se envía al reactivar la cuenta
      if (estado === 403) return this.desactivada.set((await this.datos.resumen()).sinEnviar);
      if (estado === 401) return this.errorClave.set('Correo o contraseña incorrectos.');
      this.error.set(mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
