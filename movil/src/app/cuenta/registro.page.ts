import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonToolbar } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { UiBoton, UiCampo } from '../ui';
import { UiCurvas } from '../ui/curvas';

type Errores = Partial<Record<'nombre' | 'email' | 'password', string>>;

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
  imports: [Aviso, FormsModule, RouterLink, IonBackButton, IonButtons, IonContent, IonHeader, IonToolbar, UiBoton, UiCampo, UiCurvas],
  styles: `
    h1, p { margin: 0; }
    :host { background: var(--fondo); }
    ion-toolbar.vt-barra { --background: var(--fondo); --border-width: 0; }
    .entrada { display: grid; align-content: start; gap: var(--espacio-6); padding: var(--espacio-3) var(--espacio-5) var(--espacio-6); }
    .entrada > :not(ui-curvas) { position: relative; }
    header { display: grid; gap: var(--espacio-2); }
    h1 { font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    header p { font-size: var(--letra-cuerpo); color: var(--suave); }
    form { display: grid; gap: var(--espacio-4); }
    .nota { font-size: var(--letra-detalle); line-height: 1.5; color: var(--suave); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/login" text="" aria-label="Volver" /></ion-buttons>
      </ion-toolbar>
    </ion-header>
    @if (error() && !hayErrores()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="entrada ui-bienvenida">
        <ui-curvas />
        <header>
          <h1>Crear cuenta</h1>
          <p>Para reportar criaderos de mosquitos</p>
        </header>
        <form (ngSubmit)="crear()" novalidate>
          <ui-campo etiqueta="Nombre" autocompletar="name" [error]="errores().nombre ?? ''" [(valor)]="nombre" />
          <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [error]="errores().email ?? ''" [(valor)]="email" />
          <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="new-password" ayuda="Entre 8 y 72 caracteres." [error]="errores().password ?? ''" [(valor)]="password" />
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
  /** Los campos que hay que corregir: cada error sale junto al suyo. */
  readonly errores = signal<Errores>({});
  protected readonly hayErrores = computed(() => Object.keys(this.errores()).length > 0);

  async crear(): Promise<void> {
    const nombre = this.nombre.trim();
    const email = this.email.trim();
    const errores = this.revisar(nombre, email);
    this.errores.set(errores);
    const primero = errores.nombre ?? errores.email ?? errores.password;
    if (primero) return this.error.set(primero);
    if (this.enviando()) return;

    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.registrar(nombre, email, this.password);
    } catch (e) {
      const status = e instanceof HttpErrorResponse ? e.status : 0;
      const texto = RECHAZOS[status] ?? mensajeError(e);
      if (status === 409) this.errores.set({ email: texto });
      this.error.set(texto);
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

  private revisar(nombre: string, email: string): Errores {
    const errores: Errores = {};
    if (!nombre) errores.nombre = 'Escribe tu nombre.';
    if (!CORREO.test(email)) errores.email = 'Escribe un correo válido.';
    // El servidor cifra con BCrypt, que admite 72 bytes: una «ñ» cuenta por dos
    if (this.password.length < 8 || new TextEncoder().encode(this.password).length > 72) {
      errores.password = 'La contraseña debe tener entre 8 y 72 caracteres.';
    }
    return errores;
  }
}
