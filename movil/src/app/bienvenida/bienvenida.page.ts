import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon, NavController, Platform } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, locationOutline, lockClosedOutline } from 'ionicons/icons';
import { Bienvenida } from '../core/bienvenida';
import { Permisos } from '../core/permisos';
import { masDe } from '../core/pestanas';
import { Sesion } from '../core/sesion';
import { UiBoton } from '../ui';
import { UiCurvas } from '../ui/curvas';
import { UiLogo } from '../ui/logo';

const PASOS = [
  {
    titulo: 'Vigila el dengue desde tu patio',
    texto: 'AEDEX junta los reportes de la gente de El Oro y el trabajo de campo para saber dónde se acumula agua donde cría el mosquito.',
  },
  {
    titulo: 'Funciona aunque no haya señal',
    texto: 'Reporta o registra una inspección sin conexión. Queda guardado en tu teléfono y se envía solo cuando vuelve la señal.',
  },
  {
    titulo: 'Tú decides qué compartes',
    texto: 'Los permisos se piden solo cuando los necesitas y puedes negarlos. Nunca pedimos tu cédula, tu teléfono ni tu dirección exacta.',
  },
];

/**
 * Tres pantallas: qué es la app, que funciona sin señal y qué permisos pide y para qué. Salen solas una
 * vez, antes de la entrada, y después se abren desde «Más», en «Cómo usar AEDEX», y vuelven ahí.
 */
@Component({
  selector: 'app-bienvenida',
  imports: [IonContent, IonIcon, UiBoton, UiLogo, UiCurvas],
  styles: `
    h1, p { margin: 0; }
    .hoja { position: relative; display: flex; flex-direction: column; gap: var(--espacio-5); min-height: 100%;
      padding: calc(var(--espacio-7) + var(--espacio-5)) var(--espacio-5) var(--espacio-5); }
    .marca { display: flex; align-items: center; gap: var(--espacio-3); font-family: var(--fuente-titulo); font-size: var(--letra-cuerpo); font-weight: var(--peso-titulo); color: var(--titulo); }
    .marca ui-logo { width: 44px; height: 44px; }
    .paso { display: grid; gap: var(--espacio-3); margin-top: auto; animation: ui-abrir var(--normal) var(--curva) both; }
    h1 { font-size: var(--letra-titulo); line-height: 1.15; letter-spacing: -0.02em; text-wrap: balance; }
    .paso p { font-size: var(--letra-cuerpo); line-height: 1.5; }
    .permisos { display: grid; gap: var(--espacio-3); margin: var(--espacio-2) 0 0; padding: 0; list-style: none; }
    .permisos li { display: flex; gap: var(--espacio-3); font-size: var(--letra-cuerpo); line-height: 1.4; }
    .permisos ion-icon { flex: none; font-size: var(--icono); color: var(--titulo); }
    .permisos strong { display: block; font-weight: var(--peso-etiqueta); color: var(--titulo); }
    .pasos { display: flex; gap: var(--espacio-2); }
    .punto { width: 20px; height: 3px; border-radius: var(--radio-s); background: var(--borde); }
    .punto[aria-current='step'] { background: var(--titulo); }
    .acciones { display: grid; gap: var(--espacio-2); }
    .acciones > :last-child:not(:first-child) { justify-self: center; }
  `,
  template: `
    <ion-content>
      <div class="hoja ui-bienvenida">
        <ui-curvas />
        <div class="marca"><ui-logo />AEDEX</div>
        @for (p of [paso()]; track p.titulo) {
          <div class="paso">
            <h1>{{ p.titulo }}</h1>
            <p>{{ p.texto }}</p>
            @if (ultimo()) {
              <ul class="permisos">
                <li><ion-icon name="camera-outline" aria-hidden="true" /><span><strong>Cámara</strong>Para leer el QR de la ovitrampa y fotografiar un criadero.</span></li>
                <li><ion-icon name="location-outline" aria-hidden="true" /><span><strong>Ubicación aproximada</strong>Se redondea a unos 100 m en tu teléfono antes de enviarse. Sin rastreo en segundo plano.</span></li>
                <li><ion-icon name="lock-closed-outline" aria-hidden="true" /><span><strong>Tu cuenta</strong>{{ nativo ? 'La sesión se guarda cifrada en el teléfono.' : 'La sesión se guarda en este navegador hasta que la cierras.' }}</span></li>
              </ul>
            }
          </div>
        }
        <div class="pasos" role="group" [attr.aria-label]="'Pantalla ' + (indice() + 1) + ' de ' + total">
          @for (p of puntos; track $index) {
            <span class="punto" [attr.aria-current]="$index === indice() ? 'step' : null"></span>
          }
        </div>
        <div class="acciones">
          <button uiBoton principal (click)="siguiente()">{{ !ultimo() ? 'Siguiente' : dentro ? 'Entendido' : 'Empezar' }}</button>
          @if (!ultimo()) {
            <button uiBoton variante="texto" (click)="terminar()">{{ dentro ? 'Volver a Más' : 'Saltar' }}</button>
          }
        </div>
      </div>
    </ion-content>
  `,
})
export class BienvenidaPage {
  private readonly bienvenida = inject(Bienvenida);
  private readonly router = inject(Router);
  private readonly nav = inject(NavController);
  private readonly plataforma = inject(Platform);
  private readonly rol = inject(Sesion).usuario()?.rol;
  /** Abierta desde «Más», con la sesión iniciada. */
  protected readonly dentro = !!this.rol;
  private atrasTelefono?: { unsubscribe(): void };
  /** En el navegador la sesión no va cifrada (core/almacen-seguro.ts). */
  protected readonly nativo = inject(Permisos).nativo;
  readonly total = PASOS.length;
  readonly puntos = PASOS;
  readonly indice = signal(0);
  readonly paso = computed(() => PASOS[this.indice()]);
  readonly ultimo = computed(() => this.indice() === PASOS.length - 1);

  constructor() {
    addIcons({ cameraOutline, locationOutline, lockClosedOutline });
  }

  /** El «volver» del teléfono retrocede un paso; en el primero sale a «Más» o, sin sesión, de la app. */
  ionViewWillEnter(): void {
    this.atrasTelefono?.unsubscribe();
    this.atrasTelefono = this.plataforma.backButton.subscribeWithPriority(10, (seguir) => {
      if (this.indice() > 0) this.indice.update((i) => i - 1);
      else if (this.dentro) void this.terminar();
      else seguir();
    });
  }

  ionViewWillLeave(): void {
    this.atrasTelefono?.unsubscribe();
    this.atrasTelefono = undefined;
  }

  siguiente(): void {
    if (this.ultimo()) void this.terminar();
    else this.indice.update((i) => i + 1);
  }

  async terminar(): Promise<void> {
    await this.bienvenida.marcar();
    if (this.dentro) await this.nav.navigateBack(masDe(this.rol));
    else await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
