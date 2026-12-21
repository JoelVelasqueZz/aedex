import { Component, computed, inject, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, locationOutline } from 'ionicons/icons';
import { Permisos } from '../core/permisos';
import { UiBoton, UiTarjeta } from '../ui';

const TEXTOS = {
  camara: {
    icono: 'camera-outline',
    titulo: 'La cámara está bloqueada',
    para: 'Se usa para leer el código de la trampa y para la foto del criadero.',
    alternativa: 'Puedes escribir la dirección impresa bajo el QR.',
  },
  ubicacion: {
    icono: 'location-outline',
    titulo: 'La ubicación está bloqueada',
    para: 'Se usa para comprobar que estás junto a la trampa o para ubicar el criadero de forma aproximada.',
    alternativa: 'Sin ella no se puede enviar el registro.',
  },
} as const;

/**
 * Permiso denegado: dice para qué sirve, qué se puede hacer sin él y lleva a los ajustes del
 * sistema (en el navegador, a los del sitio).
 */
@Component({
  selector: 'app-permiso-denegado',
  imports: [IonIcon, UiBoton, UiTarjeta],
  template: `
    <ui-tarjeta>
      <div class="ui-identidad">
        <span class="ui-fila__icono ui-fila__icono--aviso"><ion-icon [name]="texto().icono" aria-hidden="true" /></span>
        <div class="ui-fila__texto">
          <span class="ui-fila__titulo">{{ texto().titulo }}</span>
          <span class="ui-fila__detalle">{{ texto().para }}</span>
        </div>
      </div>
      <p class="ui-suave">{{ texto().alternativa }}</p>
      @if (permisos.nativo) {
        <button uiBoton principal (click)="abrir()">Abrir ajustes</button>
      } @else {
        <p class="ui-suave">Permítela en los ajustes del sitio (el candado junto a la dirección) y vuelve a intentar.</p>
      }
      <button uiBoton variante="texto" (click)="ahoraNo.emit()">Ahora no</button>
    </ui-tarjeta>
  `,
})
export class PermisoDenegado {
  readonly permisos = inject(Permisos);
  readonly permiso = input.required<'camara' | 'ubicacion'>();
  readonly ahoraNo = output<void>();
  protected readonly texto = computed(() => TEXTOS[this.permiso()]);

  constructor() {
    addIcons({ cameraOutline, locationOutline });
  }

  protected abrir(): void {
    void this.permisos.abrirAjustesDelSistema();
  }
}

/** ¿El fallo de lectura es un permiso de cámara negado? (navegador y plugin de Android) */
export function camaraNegada(e: unknown): boolean {
  const { name, message } = (e ?? {}) as { name?: unknown; message?: unknown };
  return name === 'NotAllowedError' || (typeof message === 'string' && /permission|permiso/i.test(message) && /den|negad/i.test(message));
}
