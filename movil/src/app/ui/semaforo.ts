import { booleanAttribute, Component, computed, input } from '@angular/core';
import { UiTanque, alturaDeNivel } from './tanque';

export type NivelSemaforo = 'verde' | 'amarillo' | 'naranja' | 'rojo' | 'sin-datos';

export interface InfoNivel {
  /** Texto del nivel: es lo que se lee primero. */
  texto: string;
  /** Cómo se llama en la escala que va junto al tanque. */
  corto: string;
  /** Una frase sobre el patio; nunca consejo médico. */
  guia: string;
  /** Fracción del depósito llena (0 a 1). */
  llenado: number;
}

/** Los cuatro niveles de la semana más «sin datos». El color nunca va solo: lleva texto y nivel de agua. */
export const NIVELES: Record<NivelSemaforo, InfoNivel> = {
  verde: { texto: 'Dentro de lo habitual', corto: 'Habitual', guia: 'Mantén tu revisión semanal del patio.', llenado: 0.26 },
  amarillo: { texto: 'Por encima de lo habitual', corto: 'Por encima', guia: 'Esta semana, revisa el patio dos veces.', llenado: 0.48 },
  naranja: { texto: 'Alerta', corto: 'Alerta', guia: 'Vacía o tapa cada recipiente con agua del patio.', llenado: 0.7 },
  rojo: { texto: 'Muy por encima de lo habitual', corto: 'Muy por encima', guia: 'Hoy, vacía, tapa o voltea los recipientes con agua.', llenado: 0.9 },
  'sin-datos': { texto: 'Sin datos recientes', corto: '', guia: 'Aún no hay una estimación para esta semana.', llenado: 0 },
};

const ESCALA = (['rojo', 'naranja', 'amarillo', 'verde'] as const).map((nivel) => ({
  nivel,
  texto: NIVELES[nivel].corto,
  sitio: alturaDeNivel(NIVELES[nivel].llenado) * 100,
}));

/**
 * La pieza principal de la app. El mosquito cría en agua quieta: el nivel del tanque sube con la situación de
 * la semana y el agua toma el color del nivel. Sin datos, el tanque está tapado: no se confunde con uno vacío.
 */
@Component({
  selector: 'ui-semaforo',
  imports: [UiTanque],
  template: `
    @if (contexto()) {
      <span class="ui-semaforo__contexto">{{ contexto() }}</span>
    }
    <strong class="ui-semaforo__nivel">{{ info().texto }}</strong>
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
    <p class="ui-semaforo__texto">{{ guia() || info().guia }}</p>
    @if (preliminar() || estimacion()) {
      <span class="ui-semaforo__pie">{{ preliminar() ? 'Datos preliminares' : '' }}{{ preliminar() && estimacion() ? ', ' : '' }}{{ estimacion() ? 'Estimación' : '' }}</span>
    }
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
  protected readonly sinDatos = computed(() => this.nivel() === 'sin-datos');
  protected readonly clases = computed(() => `ui-semaforo ui-semaforo--${this.nivel()}`);
  protected readonly escala = ESCALA;
}
