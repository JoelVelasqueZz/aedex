import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { UiBoton, UiCampo } from '../ui';

const CORREO = /^\S+@\S+\.\S+$/;

/** Lo que el servidor contesta, dicho para quien se está registrando. */
const RECHAZOS: Record<number, string> = {
  400: 'Revisa el nombre, el correo y la contraseña.',
  409: 'Ese correo ya tiene una cuenta. Entra con él o usa otro.',
  429: 'Demasiados intentos. Espera un minuto y vuelve a probar.',
};

/** Registro público: auth-service crea siempre una cuenta CIUDADANO. */
@Component({
  selector: 'app-registro',
  imports: [Aviso, FormsModule, RouterLink, IonBackButton, IonButtons, IonContent, IonHeader, IonToolbar, UiBoton, UiCampo],
  styles: `
    h1, p { margin: 0; }
    :host { background: var(--fondo); }
    ion-toolbar.vt-barra { --background: var(--fondo); --border-width: 0; }
    .entrada { display: grid; align-content: start; gap: var(--espacio-6); padding: var(--espacio-3) var(--espacio-5) var(--espacio-6); }
    .entrada > :not(.ui-curvas) { position: relative; }
    header { display: grid; gap: var(--espacio-2); }
    h1 { font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    header p { font-size: var(--letra-subtitulo); color: var(--suave); }
    form { display: grid; gap: var(--espacio-4); }
    .nota { font-size: var(--letra-texto); line-height: 1.5; color: var(--suave); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/login" text="" aria-label="Volver" /></ion-buttons>
      </ion-toolbar>
    </ion-header>
    @if (error() && !campo()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="entrada ui-bienvenida">
        <div class="ui-curvas" aria-hidden="true"></div>
        <header>
          <h1>Crear cuenta</h1>
          <p>Para reportar criaderos de mosquitos</p>
        </header>
        <form (ngSubmit)="crear()" novalidate>
          <ui-campo etiqueta="Nombre" autocompletar="name" [error]="campo() === 'nombre' ? error() : ''" [(valor)]="nombre" />
          <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [error]="campo() === 'email' ? error() : ''" [(valor)]="email" />
          <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="new-password" ayuda="Entre 8 y 72 caracteres." [error]="campo() === 'password' ? error() : ''" [(valor)]="password" />
          <p class="nota">Al crear la cuenta aceptas el <a routerLink="/privacidad">aviso de privacidad</a>.</p>
          <button uiBoton principal type="submit" [disabled]="enviando()">{{ enviando() ? 'Creando…' : 'Crear cuenta' }}</button>
        </form>
      </div>
    </ion-content>
  `,
})
export class RegistroPage {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  nombre = '';
  email = '';
  password = '';
  readonly enviando = signal(false);
  readonly error = signal('');
  /** El campo que hay que corregir: su error sale junto a él. */
  readonly campo = signal<'' | 'nombre' | 'email' | 'password'>('');

  async crear(): Promise<void> {
    const nombre = this.nombre.trim();
    const email = this.email.trim();
    const falta = this.revisar(nombre, email);
    this.campo.set(falta?.campo ?? '');
    if (falta) return this.error.set(falta.texto);
    if (this.enviando()) return;

    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.registrar(nombre, email, this.password);
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      if (status === 409) this.campo.set('email');
      this.error.set(RECHAZOS[status] ?? mensajeError(e));
      this.enviando.set(false);
      return;
    }
    try {
      await this.sesion.entrar(email, this.password);
      await this.router.navigateByUrl('/ciudadano', { replaceUrl: true });
    } catch {
      // La cuenta ya existe: desde la entrada se puede usar
      await this.router.navigateByUrl('/login', { replaceUrl: true });
    } finally {
      this.password = '';
      this.enviando.set(false);
    }
  }

  private revisar(nombre: string, email: string): { campo: 'nombre' | 'email' | 'password'; texto: string } | null {
    if (!nombre) return { campo: 'nombre', texto: 'Escribe tu nombre.' };
    if (!CORREO.test(email)) return { campo: 'email', texto: 'Escribe un correo válido.' };
    // El servidor cifra con BCrypt, que admite 72 bytes: una «ñ» cuenta por dos
    if (this.password.length < 8 || new TextEncoder().encode(this.password).length > 72) {
      return { campo: 'password', texto: 'La contraseña debe tener entre 8 y 72 caracteres.' };
    }
    return null;
  }
}
