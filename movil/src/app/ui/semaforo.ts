import { booleanAttribute, Component, afterNextRender, computed, input, signal } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircle, arrowUpCircle, checkmarkCircle, timeOutline, warning } from 'ionicons/icons';
import { UiChip } from './chip';

export type NivelSemaforo = 'verde' | 'amarillo' | 'naranja' | 'rojo' | 'sin-datos';

export interface InfoNivel {
  /** Texto del nivel: es lo que se lee primero. */
  texto: string;
  icono: string;
  /** Una frase sobre el patio; nunca consejo médico. */
  guia: string;
  /** Fracción del depósito llena (0 a 1). */
  llenado: number;
}

/** Los cuatro niveles de la semana más «sin datos». El color nunca va solo: lleva texto, icono y nivel de agua. */
export const NIVELES: Record<NivelSemaforo, InfoNivel> = {
  verde: { texto: 'Dentro de lo habitual', icono: 'checkmark-circle', guia: 'Mantén tu revisión semanal del patio.', llenado: 0.3 },
  amarillo: { texto: 'Por encima de lo habitual', icono: 'arrow-up-circle', guia: 'Esta semana, revisa el patio dos veces.', llenado: 0.52 },
  naranja: { texto: 'Alerta', icono: 'warning', guia: 'Vacía o tapa cada recipiente con agua del patio.', llenado: 0.74 },
  rojo: { texto: 'Muy por encima de lo habitual', icono: 'alert-circle', guia: 'Hoy, vacía, tapa o voltea los recipientes con agua.', llenado: 0.92 },
  'sin-datos': { texto: 'Sin datos recientes', icono: 'time-outline', guia: 'Aún no hay una estimación para esta semana.', llenado: 0 },
};

/** Parte baja y alta del interior del depósito, en unidades del SVG. */
const FONDO = 122;
const ALTO = 116;
const MARCAS = [NIVELES.verde, NIVELES.amarillo, NIVELES.naranja, NIVELES.rojo].map((n) => FONDO - ALTO * n.llenado);

let siguiente = 0;

/**
 * La pieza principal de la app. El mosquito cría en agua quieta: el nivel del depósito sube con
 * la situación de la semana y el agua toma el color del nivel. Al abrirse, el agua sube una vez.
 */
@Component({
  selector: 'ui-semaforo',
  imports: [IonIcon, UiChip],
  template: `
    @if (contexto()) {
      <span class="ui-semaforo__contexto">{{ contexto() }}</span>
    }
    <span class="ui-semaforo__nivel">
      <ion-icon [name]="info().icono" aria-hidden="true" />
      {{ info().texto }}
    </span>
    <svg class="ui-semaforo__deposito" viewBox="0 0 88 128" aria-hidden="true">
      <defs>
        <clipPath [attr.id]="idClip"><rect x="8" y="6" width="52" height="116" rx="16" /></clipPath>
      </defs>
      <g [attr.clip-path]="'url(#' + idClip + ')'">
        <g class="ui-semaforo__agua-grupo" [style.transform]="'translateY(' + nivelAgua() + 'px)'">
          <path class="ui-semaforo__agua" d="M0 6Q11 0 22 6T44 6T66 6V140H0Z" />
        </g>
      </g>
      <rect class="ui-semaforo__vidrio" x="8" y="6" width="52" height="116" rx="16" />
      @for (y of marcas; track $index) {
        <path class="ui-semaforo__marca" [class.ui-semaforo__marca--activa]="$index === indice()" [attr.d]="'M66 ' + y + 'H' + ($index === indice() ? 82 : 74)" />
      }
    </svg>
    <div class="ui-semaforo__cuerpo">
      <p class="ui-semaforo__texto">{{ guia() || info().guia }}</p>
      @if (preliminar() || estimacion()) {
        <span class="ui-semaforo__pie">
          @if (preliminar()) {
            <ui-chip>Datos preliminares</ui-chip>
          }
          @if (estimacion()) {
            <ui-chip>Estimación</ui-chip>
          }
        </span>
      }
    </div>
  `,
  host: {
    '[class]': 'clases()',
    role: 'group',
    '[attr.aria-label]': "'Situación de la semana: ' + info().texto",
  },
})
export class UiSemaforo {
  readonly nivel = input.required<NivelSemaforo>();
  /** Línea corta sobre el nivel, p. ej. «El Oro, semana 48». */
  readonly contexto = input('');
  /** Sustituye la frase de cada nivel. */
  readonly guia = input('');
  readonly preliminar = input(false, { transform: booleanAttribute });
  readonly estimacion = input(false, { transform: booleanAttribute });

  protected readonly info = computed(() => NIVELES[this.nivel()]);
  protected readonly indice = computed(() => ['verde', 'amarillo', 'naranja', 'rojo'].indexOf(this.nivel()));
  protected readonly clases = computed(() => `ui-semaforo ui-semaforo--${this.nivel()}`);
  protected readonly marcas = MARCAS;
  protected readonly idClip = `ui-tanque-${++siguiente}`;
  private readonly listo = signal(false);
  protected readonly nivelAgua = computed(() => (this.listo() ? FONDO - ALTO * this.info().llenado : 140));

  constructor() {
    addIcons({ alertCircle, arrowUpCircle, checkmarkCircle, timeOutline, warning });
    // El agua sube una sola vez, al abrir la pantalla (con «Reducir animaciones» aparece ya arriba)
    afterNextRender(() => this.listo.set(true));
  }
}
