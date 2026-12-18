import { Component, computed, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronForward, logOutOutline, settingsOutline } from 'ionicons/icons';
import { FranjaSync } from '../componentes/franja-sync';
import { Demo } from '../core/demo/demo';
import { Sesion } from '../core/sesion';

const ROLES: Record<string, string> = { TECNICO: 'Técnico de campo', SUPERVISOR: 'Supervisión', ADMIN: 'Administración' };

@Component({
  selector: 'app-perfil',
  imports: [FranjaSync, RouterLink, IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar],
  styles: `
    .usuario { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
    .inicial { width: 56px; height: 56px; flex: none; border-radius: 50%; display: grid; place-items: center;
      background: var(--vt-acento-fondo); color: var(--vt-acento-texto); font-size: 24px; font-weight: 700; }
    h2 { margin: 0 0 var(--vt-e1); font-size: var(--vt-cuerpo); font-weight: 600; overflow-wrap: anywhere; }
    p { margin: 0; }
    .ajustes { display: flex; align-items: center; gap: var(--vt-e2); width: 100%; min-height: 72px;
      margin-bottom: var(--vt-e3); color: inherit; font: inherit; text-align: start; text-decoration: none; }
    .ajustes > ion-icon:first-child { flex: none; font-size: 28px; color: var(--vt-acento-texto); }
    .ajustes span { flex: 1; }
    .ajustes strong { display: block; margin-bottom: 2px; }
    .ajustes small { display: block; font-size: var(--vt-aux); line-height: 1.4; }
    .nota { margin: var(--vt-e2) 0 0; font-size: var(--vt-aux); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>Perfil</ion-title></ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <section class="vt-tarjeta usuario">
          <span class="inicial" aria-hidden="true">{{ inicial() }}</span>
          <div>
            <h2>{{ sesion.usuario()?.email }}</h2>
            <p class="vt-suave">{{ rol() }}</p>
          </div>
        </section>
        <a class="vt-tarjeta ajustes" routerLink="/ajustes">
          <ion-icon name="settings-outline" aria-hidden="true" />
          <span>
            <strong>Ajustes</strong>
            <small class="vt-suave">{{ resumen() }}</small>
          </span>
          <ion-icon class="vt-suave" name="chevron-forward" aria-hidden="true" />
        </a>
        <ion-button expand="block" fill="outline" (click)="salir()">
          <ion-icon slot="start" name="log-out-outline" aria-hidden="true" />
          Cerrar sesión
        </ion-button>
        <p class="nota vt-suave">Lo que aún no se ha enviado se queda guardado en este teléfono.</p>
      </div>
      <div slot="fixed" class="vt-flotantes"><app-franja-sync /></div>
    </ion-content>
  `,
})
export class PerfilPage {
  readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly demo = inject(Demo);
  readonly inicial = computed(() => (this.sesion.usuario()?.email[0] ?? '?').toUpperCase());
  readonly rol = computed(() => ROLES[this.sesion.usuario()?.rol ?? ''] ?? '');
  readonly resumen = computed(() =>
    this.demo.datos() ? 'Modo demostración activo' : 'Apariencia, texto, sincronización, permisos y más',
  );

  constructor() {
    addIcons({ chevronForward, logOutOutline, settingsOutline });
  }

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
