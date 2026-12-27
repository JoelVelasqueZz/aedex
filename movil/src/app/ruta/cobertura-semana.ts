import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, input, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { urlApi } from '../core/api';
import { UiProgreso } from '../ui';
import { Demo } from '../core/demo/demo';

interface Total {
  activas: number;
  visitadas: number;
  porcentaje: number | null;
}

const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

/** Cuántas ovitrampas se han visitado en la semana, según el servidor. */
@Component({
  selector: 'app-cobertura-semana',
  imports: [EtiquetaSimulado, UiProgreso],
  styles: `ui-progreso { display: block; margin-top: var(--espacio-3); } p { margin: 0; font-size: var(--letra-detalle); text-wrap: balance; }`,
  template: `
    @if (!demo.datos() && visto(); as e) {
      <p class="vt-suave" aria-live="polite">
        @if (e === 'sin-conexion') {
          Sin conexión: no se pudo consultar la cobertura de la semana.
        } @else if (e === 'error') {
          No se pudo consultar la cobertura de la semana.
        } @else if (e.visitadas) {
          Esta semana: {{ e.visitadas }} de {{ e.activas }} ovitrampas visitadas ({{ formato(e.porcentaje ?? 0) }}&nbsp;%)
          @if (etiqueta()) {
            <app-etiqueta-simulado />
          }
        } @else {
          Aún no hay ovitrampas visitadas esta semana.
        }
      </p>
      @if (e !== 'error' && e !== 'sin-conexion' && e.visitadas) {
        <ui-progreso [valor]="e.visitadas / e.activas" etiqueta="Ovitrampas visitadas esta semana" />
      }
    }
  `,
})
export class CoberturaSemana {
  private readonly http = inject(HttpClient);
  readonly demo = inject(Demo);
  /** Falso si la pantalla ya lleva su etiqueta: basta una. */
  readonly etiqueta = input(true);
  /** La cuenta de una parte de la ruta, en lugar de la del servidor. */
  readonly parte = input<Total | null>(null);
  readonly estado = signal<Total | 'sin-conexion' | 'error' | null>(null);
  protected readonly visto = computed(() => this.parte() ?? this.estado());
  readonly formato = (n: number) => numero.format(n);
  private turno = 0;

  async cargar(): Promise<void> {
    if (this.demo.datos()) return;
    const turno = ++this.turno;
    let estado: Total | 'sin-conexion' | 'error';
    try {
      const r = await firstValueFrom(
        this.http.get<{ total: Total }>(`${urlApi()}/api/trampas/cobertura`).pipe(timeout(8000)),
      );
      estado = r.total;
    } catch (e) {
      estado = e instanceof HttpErrorResponse && e.status !== 0 ? 'error' : 'sin-conexion';
    }
    if (turno === this.turno) this.estado.set(estado);
  }
}
