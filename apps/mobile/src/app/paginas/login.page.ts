import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonSpinner, IonText, IonTitle, IonToolbar } from '@ionic/angular';
import { mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';

@Component({
  selector: 'app-login',
  imports: [FormsModule, IonButton, IonContent, IonHeader, IonInput, IonItem, IonList, IonSpinner, IonText, IonTitle, IonToolbar],
  template: `
    <ion-header>
      <ion-toolbar color="primary"><ion-title>VectorTrack El Oro</ion-title></ion-toolbar>
    </ion-header>
    <ion-content class="ion-padding">
      <form (ngSubmit)="entrar()">
        <ion-list>
          <ion-item>
            <ion-input label="Correo" labelPlacement="stacked" type="email" name="email" autocomplete="username" [(ngModel)]="email" />
          </ion-item>
          <ion-item>
            <ion-input label="Contraseña" labelPlacement="stacked" type="password" name="password" autocomplete="current-password" [(ngModel)]="password" />
          </ion-item>
        </ion-list>
        @if (error()) {
          <ion-text color="danger"><p role="alert">{{ error() }}</p></ion-text>
        }
        <ion-button type="submit" expand="block" [disabled]="enviando()">
          @if (enviando()) { <ion-spinner name="dots" /> } @else { Entrar }
        </ion-button>
      </form>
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
    if (!this.email || !this.password) return this.error.set('Escriba el correo y la contraseña');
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
