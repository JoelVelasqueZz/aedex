import { Component, booleanAttribute, computed, inject, input, output } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { cameraOutline, locationOutline } from 'ionicons/icons';
import { Permisos } from '../core/permisos';
import { esIOS } from '../core/plataforma-web';
import { UiBoton } from '../ui';

/** En el navegador no se pueden abrir los ajustes desde la app: se dice dónde están. */
export const comoPermitir = (ios = esIOS()): string =>
  ios
    ? 'En el iPhone, abre Ajustes. Cámara: Apps, Safari, Cámara. Ubicación: Privacidad y seguridad, Localización, Sitios web de Safari, con «Ubicación precisa» activada. Después vuelve a abrir AEDEX.'
    : 'Los permisos se cambian en los ajustes del sitio (el candado junto a la dirección).';

const TEXTOS = {
  camara: {
    icono: 'camera-outline',
    titulo: 'La cámara está bloqueada',
    para: 'Se usa para leer el código de la ovitrampa y para la foto del criadero.',
    alternativa: 'Puedes escribir la dirección impresa bajo el QR.',
  },
  ubicacion: {
    icono: 'location-outline',
    titulo: 'La ubicación está bloqueada',
    para: 'Se usa para comprobar que estás junto a la ovitrampa.',
    alternativa: 'Sin ella no se puede enviar el registro.',
  },
  /** Al reportar un criadero hay otra salida, y la pantalla la ofrece justo debajo. */
  zona: {
    icono: 'location-outline',
    titulo: 'La ubicación está bloqueada',
    para: 'Se usa para ubicar el criadero.',
    alternativa: '',
  },
} as const;

/**
 * Permiso denegado: dice para qué sirve, qué se puede hacer sin él y lleva a los ajustes del
 * sistema (en el navegador, a los del sitio).
 */
@Component({
  selector: 'app-permiso-denegado',
  imports: [IonIcon, UiBoton],
  styles: `
    :host { display: grid; justify-items: start; gap: var(--espacio-3); padding: var(--espacio-4) 0; }
    :host(.en-formulario) { padding: 0; }
    ion-icon { font-size: var(--icono-l); color: var(--suave); }
    h2 { margin: 0; font-size: var(--letra-seccion); font-weight: var(--peso-titulo); text-wrap: balance; }
    .no { margin-inline-start: calc(-1 * var(--espacio-3)); }
    .principal { width: 100%; margin-top: var(--espacio-2); }
  `,
  template: `
    <ion-icon [name]="texto().icono" aria-hidden="true" />
    <h2>{{ texto().titulo }}</h2>
    <p class="ui-texto">{{ texto().para }} {{ texto().alternativa }}</p>
    @if (permisos.nativo) {
      <button uiBoton principal class="principal" type="button" [variante]="enFormulario() ? 'secundario' : 'primario'" (click)="abrir()">Abrir ajustes del teléfono</button>
    } @else {
      <p class="ui-texto">{{ comoPermitir }}</p>
    }
    <button uiBoton variante="texto" type="button" class="no" (click)="ahoraNo.emit()">{{ enFormulario() ? 'Reintentar' : 'Ahora no' }}</button>
  `,
  host: { '[class.en-formulario]': 'enFormulario()' },
})
export class PermisoDenegado {
  readonly permisos = inject(Permisos);
  protected readonly comoPermitir = comoPermitir();
  readonly permiso = input.required<keyof typeof TEXTOS>();
  /** Dentro de un formulario: la acción principal es la de la pantalla, y al volver de los ajustes se reintenta. */
  readonly enFormulario = input(false, { transform: booleanAttribute });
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
