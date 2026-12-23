import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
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
  imports: [Aviso, FormsModule, RouterLink, IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, UiBoton, UiCampo],
  styles: `
    form { display: grid; gap: var(--espacio-4); }
    p { margin: 0; line-height: 1.5; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/login" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Crear cuenta</ion-title>
      </ion-toolbar>
    </ion-header>
    @if (error() && !campo()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="ui-pagina">
          <form (ngSubmit)="crear()" novalidate>
            <p class="ui-suave">Para reportar criaderos de mosquitos.</p>
            <ui-campo etiqueta="Nombre" autocompletar="name" [error]="campo() === 'nombre' ? error() : ''" [(valor)]="nombre" />
            <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [error]="campo() === 'email' ? error() : ''" [(valor)]="email" />
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="new-password" ayuda="Entre 8 y 72 caracteres." [error]="campo() === 'password' ? error() : ''" [(valor)]="password" />
            <p class="ui-suave">Al crear la cuenta aceptas el <a routerLink="/privacidad">aviso de privacidad</a>.</p>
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
