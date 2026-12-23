import { Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { Sesion } from '../core/sesion';
import { UiBoton } from '../ui';
import { UiLogo } from '../ui/logo';

@Component({
  selector: 'app-sin-acceso',
  imports: [IonContent, UiBoton, UiLogo],
  styles: `
    h1, p { margin: 0; }
    .entrada { display: flex; flex-direction: column; align-items: flex-start; gap: var(--espacio-3); padding: calc(var(--espacio-7) + var(--espacio-5)) var(--espacio-5) var(--espacio-6); }
    ui-logo { width: 56px; height: 56px; margin-bottom: var(--espacio-4); color: var(--titulo); }
    h1 { font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    p { font-size: var(--letra-subtitulo); line-height: 1.5; color: var(--suave); }
    button { align-self: stretch; margin-top: auto; }
  `,
  template: `
    <ion-content>
      <div class="entrada ui-bienvenida">
        <div class="ui-curvas" aria-hidden="true"></div>
        <ui-logo />
        <h1>Sin acceso</h1>
        <p>Tu cuenta no tiene un rol que pueda usar esta aplicación. Si crees que es un error, habla con quien administra AEDEX.</p>
        <button uiBoton principal type="button" (click)="salir()">Entrar con otra cuenta</button>
      </div>
    </ion-content>
  `,
})
export class SinAccesoPage {
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
