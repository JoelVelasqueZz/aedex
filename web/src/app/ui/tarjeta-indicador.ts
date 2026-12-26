import { Component, inject, computed, input, output } from '@angular/core';
import { Simulado } from '../core/simulado';
import { Esqueleto } from './esqueleto';
import { Cifra } from './cifra';
import { EstadoError } from './estado-error';
import { Icono } from './icono';

export type EstadoDatos = 'ok' | 'cargando' | 'error' | 'vacio';

const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

@Component({
  selector: 'app-tarjeta-indicador',
  host: { '[class.llana]': 'llana()' },
  imports: [Cifra, Icono, Esqueleto, EstadoError],
  template: `
    <h2 class="sobretitulo">{{ titulo() }}</h2>
    @switch (estado()) {
      @case ('cargando') {
        <app-esqueleto />
      }
      @case ('error') {
        <app-estado-error [mensaje]="'No se pudo cargar «' + titulo() + '».'" (reintentar)="reintentar.emit()" />
      }
      @case ('vacio') {
        <p class="suave">{{ vacio() }}</p>
      }
      @default {
        @if (cifra(); as texto) {
          <p class="valor cifra">{{ texto }}</p>
          <p class="suave">{{ detalle() }}</p>
        } @else {
          <p class="valor cifra">
            @if (valor() !== null) {
              <app-cifra [valor]="valor()!" [decimales]="1" />
            } @else {
              —
            }
          </p>
          <p class="cambio">
            @if (cambio(); as c) {
              <app-icono [nombre]="c.icono" /> {{ c.texto }}
            } @else {
              Sin semana anterior para comparar
            }
          </p>
          @if (promedio() !== null) {
            <p class="suave">Promedio de semanas anteriores: {{ formato(promedio()) }}</p>
          }
        }
      }
    }
    <p class="fuente" [class.solo-lectores]="llana()">Fuente: {{ fuente() }}{{ simulado() ? sufijoSimulado() : '' }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-2); background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-5); }
    :host(.llana) { background: none; border: 0; border-radius: 0; box-shadow: none; padding: 0; }
    p { margin: 0; }
    .valor { font-size: var(--letra-cifra); font-weight: 600; line-height: 1.1; color: var(--titulo); white-space: nowrap; }
    .cambio { display: flex; align-items: center; gap: var(--espacio-2); font-weight: 600; }
    .fuente { margin-top: auto; padding-top: var(--espacio-3); color: var(--suave); font-size: var(--letra-detalle); }
  `,
})
export class TarjetaIndicador {
  readonly titulo = input.required<string>();
  readonly fuente = input.required<string>();
  readonly estado = input<EstadoDatos>('ok');
  readonly valor = input<number | null>(null);
  readonly anterior = input<number | null>(null);
  readonly promedio = input<number | null>(null);
  /** La semana no ha terminado: restarle la anterior parecería una mejora. */
  readonly enCurso = input(false);
  readonly simulado = input(false);
  /** Sin caja propia, para ir en una fila con otras. */
  readonly llana = input(false);
  /** Para lo que no se compara con la semana anterior: la cifra ya escrita y su explicación. */
  readonly cifra = input<string | null>(null);
  readonly detalle = input('');
  /** Lo que se dice cuando no hay nada que contar. */
  readonly vacio = input('Sin datos en este periodo.');
  protected readonly sufijoSimulado = inject(Simulado).sufijoFuente;
  readonly reintentar = output<void>();

  protected readonly formato = (n: number | null) => (n === null ? '—' : numero.format(n));
  protected readonly cambio = computed(() => {
    const [valor, anterior] = [this.valor(), this.anterior()];
    if (valor === null || anterior === null) return null;
    if (this.enCurso()) return { icono: 'info' as const, texto: `Hasta hoy; la semana anterior cerró con ${numero.format(anterior)}` };
    const d = valor - anterior;
    if (!d) return { icono: 'igual' as const, texto: 'Igual que la semana anterior' };
    const texto = `${numero.format(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que la semana anterior`;
    return { icono: d > 0 ? ('sube' as const) : ('baja' as const), texto };
  });
}
