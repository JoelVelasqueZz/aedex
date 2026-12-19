import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar,
} from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';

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
  imports: [
    Aviso, FormsModule, RouterLink,
    IonBackButton, IonButton, IonButtons, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar,
  ],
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
    <ion-content>
      <div class="vt-pagina">
        <form class="vt-tarjeta" (ngSubmit)="crear()" novalidate>
          <p class="vt-suave">Para reportar criaderos de mosquitos.</p>
          <ion-input fill="outline" label="Nombre" labelPlacement="stacked" name="nombre" autocomplete="name" [maxlength]="120" [(ngModel)]="nombre" />
          <ion-input fill="outline" label="Correo" labelPlacement="stacked" type="email" name="email" autocomplete="username" [maxlength]="160" [(ngModel)]="email" />
          <ion-input fill="outline" label="Contraseña" labelPlacement="stacked" type="password" name="password" autocomplete="new-password" helperText="Entre 8 y 72 caracteres." [(ngModel)]="password" />
          <p class="vt-suave">Al crear la cuenta aceptas el <a routerLink="/privacidad">aviso de privacidad</a>.</p>
          <ion-button type="submit" expand="block" [disabled]="enviando()">
            @if (enviando()) { <ion-spinner name="dots" /> } @else { Crear cuenta }
          </ion-button>
        </form>
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" [cerrable]="true" (cerrar)="error.set('')" /> }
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

  async crear(): Promise<void> {
    const nombre = this.nombre.trim();
    const email = this.email.trim();
    const falta = this.revisar(nombre, email);
    if (falta) return this.error.set(falta);
    if (this.enviando()) return;

    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.registrar(nombre, email, this.password);
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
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

  private revisar(nombre: string, email: string): string {
    if (!nombre) return 'Escribe tu nombre.';
    if (!CORREO.test(email)) return 'Escribe un correo válido.';
    // El servidor cifra con BCrypt, que admite 72 bytes: una «ñ» cuenta por dos
    if (this.password.length < 8 || new TextEncoder().encode(this.password).length > 72) {
      return 'La contraseña debe tener entre 8 y 72 caracteres.';
    }
    return '';
  }
}
