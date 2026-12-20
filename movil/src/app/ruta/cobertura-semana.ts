import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Component, inject, signal } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { urlApi } from '../core/api';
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
  imports: [EtiquetaSimulado],
  styles: `p { margin: var(--espacio-4) 0 0; text-align: center; }`,
  template: `
    @if (!demo.datos() && estado(); as e) {
      <p class="vt-suave" aria-live="polite">
        @if (e === 'sin-conexion') {
          Sin conexión: no se pudo consultar la cobertura de la semana.
        } @else if (e === 'error') {
          No se pudo consultar la cobertura de la semana.
        } @else if (e.visitadas) {
          Esta semana: {{ e.visitadas }} de {{ e.activas }} ovitrampas visitadas ({{ formato(e.porcentaje ?? 0) }}&nbsp;%)
          <app-etiqueta-simulado [icono]="false" />
        } @else {
          Aún no hay ovitrampas visitadas esta semana.
        }
      </p>
    }
  `,
})
export class CoberturaSemana {
  private readonly http = inject(HttpClient);
  readonly demo = inject(Demo);
  readonly estado = signal<Total | 'sin-conexion' | 'error' | null>(null);
  readonly formato = (n: number) => numero.format(n);
  private turno = 0;

  async cargar(): Promise<void> {
    if (this.demo.datos()) return;
    const turno = ++this.turno;
    let estado: Total | 'sin-conexion' | 'error';
    try {
      const r = await firstValueFrom(
        this.http.get<{ total: Total }>(`${urlApi('inspeccion')}/api/trampas/cobertura`).pipe(timeout(8000)),
      );
      estado = r.total;
    } catch (e) {
      estado = e instanceof HttpErrorResponse && e.status !== 0 ? 'error' : 'sin-conexion';
    }
    if (turno === this.turno) this.estado.set(estado);
  }
}
