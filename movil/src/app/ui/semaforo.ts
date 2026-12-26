import { Component, computed, input } from '@angular/core';
import { UiTanque, alturaDeNivel } from './tanque';

export type NivelSemaforo = 'verde' | 'amarillo' | 'naranja' | 'rojo' | 'sin-datos';

export interface InfoNivel {
  /** Cómo se llama el nivel, aquí y en el panel web. */
  texto: string;
  /** Qué significa, en una frase: es lo que se lee primero. */
  frase: string;
  /** Una frase sobre el patio; nunca consejo médico. */
  guia: string;
  /** Fracción del depósito llena (0 a 1). */
  llenado: number;
}

/** Los cuatro niveles de la semana más «sin datos». El color nunca va solo: lleva texto y nivel de agua. */
export const NIVELES: Record<NivelSemaforo, InfoNivel> = {
  verde: { texto: 'Normal', frase: 'Los casos de dengue son los de siempre', guia: 'Mantén tu revisión semanal del patio.', llenado: 0.26 },
  amarillo: { texto: 'Algo alto', frase: 'Hay más casos de dengue de lo normal', guia: 'Esta semana, revisa el patio dos veces.', llenado: 0.48 },
  naranja: { texto: 'Alto', frase: 'Hay bastantes más casos de dengue de lo normal', guia: 'Vacía o tapa cada recipiente con agua del patio.', llenado: 0.7 },
  rojo: { texto: 'Muy alto', frase: 'Hay muchos más casos de dengue de lo normal', guia: 'Hoy, vacía, tapa o voltea los recipientes con agua.', llenado: 0.9 },
  'sin-datos': { texto: 'Sin datos recientes', frase: 'Sin datos recientes', guia: 'Aún no hay una estimación para esta semana.', llenado: 0 },
};

const ESCALA = (['rojo', 'naranja', 'amarillo', 'verde'] as const).map((nivel) => ({
  nivel,
  texto: NIVELES[nivel].texto,
  sitio: alturaDeNivel(NIVELES[nivel].llenado) * 100,
}));

/**
 * La pieza principal de la app. El mosquito cría en agua quieta: el nivel del tanque sube con la situación de la
 * semana, y una línea y una palabra en su color dicen cuál es. Sin datos, el tanque está tapado, no vacío.
 */
@Component({
  selector: 'ui-semaforo',
  imports: [UiTanque],
  template: `
    <strong class="ui-semaforo__nivel">{{ info().frase }}</strong>
    <div class="ui-semaforo__escena">
      <ui-tanque [nivel]="info().llenado" [tapado]="sinDatos()" />
      @if (!sinDatos()) {
        <ol class="ui-semaforo__escala" aria-hidden="true">
          @for (e of escala; track e.nivel) {
            <li [class.actual]="e.nivel === nivel()" [style.top.%]="e.sitio"><span>{{ e.texto }}</span></li>
          }
        </ol>
      }
    </div>
    <!-- El dato y la estimación que explican el nivel, antes de qué hacer -->
    <ng-content />
    <p class="ui-semaforo__texto">{{ guia() || info().guia }}</p>
  `,
  host: {
    '[class]': 'clases()',
    role: 'group',
    '[attr.aria-label]': "'Situación de la semana: ' + info().texto",
  },
})
export class UiSemaforo {
  readonly nivel = input.required<NivelSemaforo>();
  /** Sustituye la frase de cada nivel. */
  readonly guia = input('');

  protected readonly info = computed(() => NIVELES[this.nivel()]);
  protected readonly sinDatos = computed(() => this.nivel() === 'sin-datos');
  protected readonly clases = computed(() => `ui-semaforo ui-semaforo--${this.nivel()}`);
  protected readonly escala = ESCALA;
}
