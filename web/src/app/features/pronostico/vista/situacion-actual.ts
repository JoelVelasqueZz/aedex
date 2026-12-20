import { Component, computed, input } from '@angular/core';
import { SerieSemanal } from '../../../ui/graficos/serie-semanal';
import { numeroSemana } from './linea';
import { estadoEnso, Oni } from './tipos';

export interface Situacion {
  casosSemanales: { anio: number; semana: number; fechaInicio: string; casos: number; estado: string }[];
  variacionAnual: { semanas: string[]; casos: number; casosPeriodoAnterior: number; porcentaje: number } | null;
  elNino: (Oni & { temporada: string }) | null;
  fechaCorte: string | null;
  fuenteDeCasos: string | null;
  fuenteDelIndice: string;
  leyenda: string;
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

/** Situación nacional con datos publicados (no es el pronóstico). */
@Component({
  selector: 'app-situacion-actual',
  imports: [SerieSemanal],
  template: `
    @let s = situacion();
    <h2 class="sobretitulo">Situación actual · Ecuador</h2>
    <p class="legal">{{ s.leyenda }}.</p>
    <app-serie-semanal nombre="Casos nacionales por semana (* preliminar)" [datos]="serie()" />
    <dl>
      <div>
        <dt>Frente al año anterior</dt>
        @if (s.variacionAnual; as v) {
          <dd><strong>{{ v.porcentaje > 0 ? '+' : '' }}{{ v.porcentaje }} %</strong> · {{ v.casos }} casos frente a {{ v.casosPeriodoAnterior }}, 4 semanas confirmadas ({{ v.semanas[0] }} a {{ v.semanas[v.semanas.length - 1] }})</dd>
        } @else {
          <dd>Sin datos para comparar</dd>
        }
      </div>
      <div>
        <dt>El Niño (contexto)</dt>
        <dd>{{ nino() }}</dd>
      </div>
    </dl>
    <p class="fuente">Fuente: {{ s.fuenteDeCasos }} · {{ s.fuenteDelIndice }} · Datos hasta {{ s.fechaCorte }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-5); }
    p, dl, dd, h2 { margin: 0; }
    dt { color: var(--suave); font-size: var(--letra-etiqueta); }
    dl { display: flex; flex-direction: column; gap: var(--espacio-3); }
    .legal { color: var(--aviso-texto); font-weight: 600; }
    .fuente { color: var(--suave); font-size: var(--letra-etiqueta); border-top: 1px solid var(--borde); padding-top: var(--espacio-3); }
  `,
})
export class SituacionActual {
  readonly situacion = input.required<Situacion>();
  protected readonly serie = computed(() =>
    this.situacion()
      .casosSemanales.slice(-8)
      .map((c) => ({ etiqueta: `S${numeroSemana(c.fechaInicio.slice(0, 10))}${c.estado === 'OK' ? '' : '*'}`, valor: c.casos })),
  );
  protected readonly nino = computed(() => {
    const o = this.situacion().elNino;
    return o ? `${estadoEnso(o.oni)}: ONI ${o.oni} (trimestre ${o.temporada}, centrado en ${MESES[o.mes - 1]} de ${o.anio})` : 'Sin dato';
  });
}
