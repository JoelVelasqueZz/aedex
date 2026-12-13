import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToggle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { logOutOutline } from 'ionicons/icons';
import { Sincronizador } from '../cola/sincronizador';
import { FranjaSync } from '../componentes/franja-sync';
import { Demo, OpcionDemo } from '../core/demo';
import { Sesion } from '../core/sesion';

const ROLES: Record<string, string> = { TECNICO: 'Técnico de campo', SUPERVISOR: 'Supervisión', ADMIN: 'Administración' };

@Component({
  selector: 'app-perfil',
  imports: [FranjaSync, IonButton, IonContent, IonHeader, IonIcon, IonTitle, IonToggle, IonToolbar],
  styles: `
    .usuario { display: flex; align-items: center; gap: 16px; margin-bottom: 16px; }
    .inicial { width: 56px; height: 56px; flex: none; border-radius: 50%; display: grid; place-items: center;
      background: var(--vt-acento-fondo); color: var(--vt-acento-texto); font-size: 24px; font-weight: 700; }
    h2 { margin: 0 0 var(--vt-e1); font-size: var(--vt-cuerpo); font-weight: 600; overflow-wrap: anywhere; }
    p { margin: 0; }
    h3 { margin: var(--vt-e3) 0 var(--vt-e1); font-size: var(--vt-cuerpo); font-weight: 700; }
    .demo { padding-block: var(--vt-e1); margin-bottom: var(--vt-e3); }
    ion-toggle { width: 100%; min-height: 64px; font-weight: 600; }
    ion-toggle span { display: block; white-space: normal; font-weight: 400; font-size: var(--vt-aux); }
    .nota { margin: var(--vt-e2) var(--vt-e1) 0; font-size: var(--vt-aux); }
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
        <h3>Modo demostración</h3>
        <section class="vt-tarjeta demo">
          <ion-toggle [checked]="demo.datos()" (ionChange)="cambiar('datos', $event.detail.checked)">
            Datos de demostración
            <span class="vt-suave">12 trampas simuladas. No se envían al servidor.</span>
          </ion-toggle>
          <ion-toggle [checked]="demo.sinSenal()" (ionChange)="cambiar('sinSenal', $event.detail.checked)">
            Simular sin señal
            <span class="vt-suave">Lo que guardes se queda en la cola.</span>
          </ion-toggle>
        </section>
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
  readonly demo = inject(Demo);
  private readonly sincronizador = inject(Sincronizador);
  readonly inicial = computed(() => (this.sesion.usuario()?.email[0] ?? '?').toUpperCase());
  readonly rol = computed(() => ROLES[this.sesion.usuario()?.rol ?? ''] ?? '');

  constructor() {
    addIcons({ logOutOutline });
  }

  async cambiar(opcion: OpcionDemo, valor: boolean): Promise<void> {
    await this.demo.poner(opcion, valor);
    // Al «recuperar la señal» se envía lo que esperaba
    if (opcion === 'sinSenal' && !valor) await this.sincronizador.sincronizar();
  }

  async salir(): Promise<void> {
    await this.sesion.salir();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
