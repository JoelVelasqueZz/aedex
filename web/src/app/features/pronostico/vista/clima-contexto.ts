import { Component, computed, input } from '@angular/core';
import { SerieSemanal } from '../../../ui/graficos/serie-semanal';
import { numeroSemana } from './linea';
import { LluviaSemana, Oni, estadoEnso } from './tipos';

const MES = new Intl.DateTimeFormat('es-EC', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const grados = new Intl.NumberFormat('es-EC', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export const temperatura = ({ oni }: Oni) =>
  Math.abs(oni) < 0.05 ? 'igual que lo normal' : `${grados.format(Math.abs(oni))} °C más ${oni > 0 ? 'cálido' : 'frío'} de lo normal`;
export const mesDe = ({ anio, mes }: Oni) => MES.format(new Date(Date.UTC(anio, mes - 1, 15)));

/** Lluvia y El Niño: contexto, no parte de la respuesta. */
@Component({
  selector: 'app-clima-contexto',
  imports: [SerieSemanal],
  template: `
    @if (barras().length) {
      <app-serie-semanal nombre="Lluvia por semana, en milímetros" prefijo="semana " [datos]="barras()" [alto]="120" />
      <p class="suave">Medida en la capital de la provincia.</p>
    } @else {
      <p>No hay datos de lluvia para estas semanas.</p>
    }
    <div>
      <h3>Temperatura del océano Pacífico, promedio de tres meses{{ unico() ? ': ' + unico() : '' }}</h3>
      @if (meses().length) {
        <dl>
          @for (m of meses(); track m.mes) {
            <div><dt>{{ m.mes }}</dt><dd>{{ m.temperatura }}</dd>@if (!unico()) {<dd class="estado">{{ m.estado }}</dd>}</div>
          }
        </dl>
      } @else {
        <p>No hay datos recientes.</p>
      }
    </div>
    <p class="suave">{{ nota() }}</p>
  `,
  styles: `
    :host { display: grid; gap: var(--espacio-4); min-width: 0; }
    h3, p, dl, dd { margin: 0; }
    h3 { margin-bottom: var(--espacio-2); font-size: var(--letra-cuerpo); }
    p { max-width: 75ch; }
    dl { max-width: 560px; }
    dl div { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.4fr) 80px; gap: var(--espacio-3); padding: var(--espacio-2) 0; border-bottom: 1px solid var(--borde); }
    dt { color: var(--suave); }
    .estado { font-weight: 600; text-align: right; }
  `,
})
export class ClimaContexto {
  readonly lluvia = input.required<LluviaSemana[]>();
  readonly oni = input.required<Oni[]>();
  readonly nota = input('');
  protected readonly barras = computed(() => this.lluvia().slice(-20).map((l) => ({ etiqueta: String(numeroSemana(l.fechaInicio.slice(0, 10))), valor: Math.round(l.lluviaMm) })));
  /** Si los seis meses dicen lo mismo, basta decirlo una vez. */
  protected readonly unico = computed(() => {
    const estados = new Set(this.meses().map((m) => m.estado));
    return estados.size === 1 ? [...estados][0] : '';
  });
  protected readonly meses = computed(() =>
    this.oni()
      .slice(-6)
      .reverse()
      .map((o) => ({ mes: mesDe(o), temperatura: temperatura(o), estado: estadoEnso(o.oni) })),
  );
}
