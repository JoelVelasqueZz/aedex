import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';

@Component({
  selector: 'app-login',
  imports: [Aviso, FormsModule, RouterLink, IonButton, IonContent, IonHeader, IonInput, IonSpinner, IonTitle, IonToolbar],
  styles: `
    .vt-cresta { padding-bottom: calc(var(--espacio-7) + var(--espacio-5)); }
    .lema { font-size: var(--letra-cifra-s); font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; margin: 0 0 var(--espacio-2); }
    form { display: grid; gap: var(--espacio-4); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>AEDEX</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-cresta">
        <h1 class="lema">Vigilancia del dengue en El Oro</h1>
        <p>Inspecciones de campo y reportes ciudadanos</p>
      </div>
      <div class="vt-pagina vt-sobre-cresta">
        <form class="vt-tarjeta" (ngSubmit)="entrar()">
          <ion-input fill="outline" label="Correo" labelPlacement="stacked" type="email" name="email" autocomplete="username" [(ngModel)]="email" />
          <ion-input fill="outline" label="Contraseña" labelPlacement="stacked" type="password" name="password" autocomplete="current-password" [(ngModel)]="password" />
          <ion-button type="submit" expand="block" [disabled]="enviando()">
            @if (enviando()) { <ion-spinner name="dots" /> } @else { Entrar }
          </ion-button>
          <ion-button fill="clear" expand="block" routerLink="/registro">Crear cuenta</ion-button>
        </form>
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" [cerrable]="true" (cerrar)="error.set('')" /> }
      </div>
    </ion-content>
  `,
})
export class LoginPage {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  email = '';
  password = '';
  readonly enviando = signal(false);
  readonly error = signal('');

  async entrar(): Promise<void> {
    if (!this.email || !this.password) return this.error.set('Escribe el correo y la contraseña');
    this.enviando.set(true);
    this.error.set('');
    try {
      await this.sesion.entrar(this.email.trim(), this.password);
      this.password = '';
      await this.router.navigateByUrl('/ruta', { replaceUrl: true });
    } catch (e) {
      const rechazado = e instanceof HttpErrorResponse && e.status === 401;
      this.error.set(rechazado ? 'Correo o contraseña incorrectos' : mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
