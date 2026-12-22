import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { DatosLocales } from '../core/datos-locales';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { UiBanner, UiBoton, UiCampo, UiTarjeta } from '../ui';

@Component({
  selector: 'app-login',
  imports: [Aviso, FormsModule, RouterLink, IonContent, UiBanner, UiBoton, UiCampo, UiTarjeta],
  styles: `
    .marca { display: grid; justify-items: start; gap: var(--espacio-3); padding: var(--espacio-6) var(--espacio-4) var(--espacio-4); }
    /* La gota llega de y=-14 a y=20 más 1 de trazo: el viewBox la cubre entera con margen */
    .marca svg { width: 48px; height: 60px; overflow: visible; }
    .marca h1 { margin: 0; font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    .marca p { margin: 0; color: var(--suave); }
    form { display: grid; gap: var(--espacio-4); }
  `,
  template: `
    <ion-content>
      <header class="marca">
        <svg viewBox="-16 -18 32 40" aria-hidden="true">
          <path class="ui-ilustracion__gota" d="M0 -14 C8 -4 12 2 12 8 A12 12 0 0 1 -12 8 C-12 2 -8 -4 0 -14 Z" />
        </svg>
        <h1>AEDEX</h1>
        <p>Vigilancia del dengue en El Oro</p>
      </header>
      <div class="ui-pagina">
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
        <ui-tarjeta>
          <form (ngSubmit)="entrar()">
            <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [(valor)]="email" />
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [(valor)]="password" />
            <button uiBoton principal type="submit" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
            <button uiBoton variante="texto" type="button" routerLink="/registro">Crear cuenta</button>
          </form>
        </ui-tarjeta>
        <p class="ui-suave">Inspecciones de campo y reportes ciudadanos. <a routerLink="/privacidad">Aviso de privacidad</a></p>
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" [cerrable]="true" (cerrar)="error.set('')" /> }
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
  readonly error = signal('');
  /** Cuántos registros hay sin enviar en el teléfono, si el servidor dijo que la cuenta está desactivada. */
  readonly desactivada = signal<number | null>(null);

  async entrar(): Promise<void> {
    if (!this.email || !this.password) return this.error.set('Escribe el correo y la contraseña');
    this.enviando.set(true);
    this.error.set('');
    this.desactivada.set(null);
    try {
      await this.sesion.entrar(this.email.trim(), this.password);
      this.password = '';
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } catch (e) {
      const estado = e instanceof HttpErrorResponse ? e.status : 0;
      // Solo pasa con la contraseña correcta. La cola no se toca: se envía al reactivar la cuenta
      if (estado === 403) return this.desactivada.set((await this.datos.resumen()).sinEnviar);
      const rechazado = estado === 401;
      this.error.set(rechazado ? 'Correo o contraseña incorrectos' : mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
