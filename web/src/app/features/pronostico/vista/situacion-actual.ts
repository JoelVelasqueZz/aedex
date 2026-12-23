import { Component, computed, input } from '@angular/core';
import { SerieSemanal } from '../../../ui/graficos/serie-semanal';
import { numeroSemana } from './linea';
import { entero } from './respuesta';
import { Oni } from './tipos';

export interface Situacion {
  casosSemanales: { anio: number; semana: number; fechaInicio: string; casos: number; estado: string }[];
  variacionAnual: { semanas: string[]; casos: number; casosPeriodoAnterior: number; porcentaje: number } | null;
  elNino: (Oni & { temporada: string }) | null;
  fechaCorte: string | null;
  fuenteDeCasos: string | null;
  fuenteDelIndice: string;
  leyenda: string;
}

/** Situación nacional con datos publicados (no es el pronóstico). */
@Component({
  selector: 'app-situacion-actual',
  imports: [SerieSemanal],
  template: `
    @let s = situacion();
    <app-serie-semanal nombre="Casos en todo el Ecuador" [datos]="serie()" [alto]="140" />
    @if (preliminares()) {
      <p class="suave">Las semanas con * son preliminares: aún pueden cambiar.</p>
    }
    @if (s.variacionAnual; as v) {
      <p>En las 4 últimas semanas confirmadas hubo <strong>{{ n(v.casos) }} casos</strong>, frente a {{ n(v.casosPeriodoAnterior) }} casos reales en las mismas semanas de hace un año ({{ v.porcentaje > 0 ? '+' : '' }}{{ n(v.porcentaje) }} %).</p>
    } @else {
      <p>No hay datos para comparar con el año anterior.</p>
    }
    <p class="suave">{{ s.leyenda }}.</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-3); min-width: 0; }
    p { max-width: 75ch; margin: 0; }
  `,
})
export class SituacionActual {
  readonly situacion = input.required<Situacion>();
  protected readonly n = entero;
  private readonly ultimas = computed(() => this.situacion().casosSemanales.slice(-8));
  protected readonly preliminares = computed(() => this.ultimas().some((c) => c.estado !== 'OK'));
  protected readonly serie = computed(() => this.ultimas().map((c) => ({ etiqueta: `Sem. ${numeroSemana(c.fechaInicio.slice(0, 10))}${c.estado === 'OK' ? '' : '*'}`, valor: c.casos })));
}
