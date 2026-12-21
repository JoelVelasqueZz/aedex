import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, locationOutline, lockClosedOutline } from 'ionicons/icons';
import { Bienvenida } from '../core/bienvenida';
import { UiBoton, UiVacio } from '../ui';

const PASOS = [
  {
    ilustracion: 'reportes' as const,
    titulo: 'Vigila el dengue desde tu patio',
    texto: 'AEDEX junta los reportes de la gente de El Oro y el trabajo de campo para saber dónde se acumula agua donde cría el mosquito.',
  },
  {
    ilustracion: 'cola' as const,
    titulo: 'Funciona aunque no haya señal',
    texto: 'Reporta o registra una inspección sin conexión. Queda guardado en tu teléfono y se envía solo cuando vuelve la señal.',
  },
  {
    ilustracion: 'sin-resultados' as const,
    titulo: 'Tú decides qué compartes',
    texto: 'Los permisos se piden solo cuando los necesitas y puedes negarlos. Nunca pedimos tu cédula, tu teléfono ni tu dirección exacta.',
  },
];

/** Tres pantallas, una sola vez: qué es la app, que funciona sin señal y qué permisos pide y para qué. */
@Component({
  selector: 'app-bienvenida',
  imports: [IonContent, IonIcon, UiBoton, UiVacio],
  styles: `
    .pasos { display: flex; justify-content: center; gap: var(--espacio-2); margin: var(--espacio-4) 0; }
    .punto { width: var(--espacio-2); height: var(--espacio-2); border-radius: 50%; background: var(--borde); }
    .punto[aria-current='step'] { width: var(--espacio-5); border-radius: var(--radio-s); background: var(--acento); }
    .permisos { display: grid; gap: var(--espacio-3); margin: 0; padding: 0; list-style: none; text-align: start; }
    .permisos li { display: flex; gap: var(--espacio-3); align-items: center; }
    .acciones { display: grid; gap: var(--espacio-2); }
  `,
  template: `
    <ion-content>
      <div class="ui-pagina ui-bienvenida">
        <ui-vacio [ilustracion]="paso().ilustracion" [titulo]="paso().titulo" [texto]="paso().texto">
          @if (ultimo()) {
            <ul class="permisos">
              <li class="ui-fila"><span class="ui-fila__icono"><ion-icon name="camera-outline" aria-hidden="true" /></span>
                <span class="ui-fila__texto"><span class="ui-fila__titulo">Cámara</span><span class="ui-fila__detalle">Para leer el QR de la trampa y fotografiar un criadero.</span></span></li>
              <li class="ui-fila"><span class="ui-fila__icono"><ion-icon name="location-outline" aria-hidden="true" /></span>
                <span class="ui-fila__texto"><span class="ui-fila__titulo">Ubicación aproximada</span><span class="ui-fila__detalle">Se redondea a unos 100 m en tu teléfono antes de enviarse. Sin rastreo en segundo plano.</span></span></li>
              <li class="ui-fila"><span class="ui-fila__icono"><ion-icon name="lock-closed-outline" aria-hidden="true" /></span>
                <span class="ui-fila__texto"><span class="ui-fila__titulo">Tu cuenta</span><span class="ui-fila__detalle">La sesión se guarda cifrada en el teléfono.</span></span></li>
            </ul>
          }
        </ui-vacio>
        <div class="pasos" role="group" [attr.aria-label]="'Pantalla ' + (indice() + 1) + ' de ' + total">
          @for (p of puntos; track $index) {
            <span class="punto" [attr.aria-current]="$index === indice() ? 'step' : null"></span>
          }
        </div>
        <div class="acciones">
          <button uiBoton principal (click)="siguiente()">{{ ultimo() ? 'Empezar' : 'Siguiente' }}</button>
          @if (!ultimo()) {
            <button uiBoton variante="texto" (click)="terminar()">Saltar</button>
          }
        </div>
      </div>
    </ion-content>
  `,
})
export class BienvenidaPage {
  private readonly bienvenida = inject(Bienvenida);
  private readonly router = inject(Router);
  readonly total = PASOS.length;
  readonly puntos = PASOS;
  readonly indice = signal(0);
  readonly paso = computed(() => PASOS[this.indice()]);
  readonly ultimo = computed(() => this.indice() === PASOS.length - 1);

  constructor() {
    addIcons({ cameraOutline, locationOutline, lockClosedOutline });
  }

  siguiente(): void {
    if (this.ultimo()) void this.terminar();
    else this.indice.update((i) => i + 1);
  }

  async terminar(): Promise<void> {
    await this.bienvenida.marcar();
    await this.router.navigateByUrl('/login', { replaceUrl: true });
  }
}
