import { Component, inject, input, output, signal } from '@angular/core';
import { Simulado } from '../core/simulado';
import { Esqueleto } from './esqueleto';
import { EstadoError } from './estado-error';
import { EstadoVacio } from './estado-vacio';
import type { EstadoDatos } from './tarjeta-indicador';

export interface Tabla {
  columnas: string[];
  filas: (string | number)[][];
}

let siguiente = 0;

/** Marco de un gráfico: el dibujo se proyecta dentro, con su descripción y la misma información en tabla. */
@Component({
  selector: 'app-tarjeta-grafico',
  imports: [Esqueleto, EstadoError, EstadoVacio],
  template: `
    <header>
      <h2 class="sobretitulo">{{ titulo() }}</h2>
      <ng-content select="[cabecera]" />
      @if (tabla() && estado() === 'ok') {
        <button type="button" class="alternar" (click)="comoTabla.set(!comoTabla())">{{ comoTabla() ? 'Ver como gráfico' : 'Ver como tabla' }}</button>
      }
    </header>
    @switch (estado()) {
      @case ('cargando') {
        <app-esqueleto [lineas]="6" />
      }
      @case ('error') {
        <app-estado-error [mensaje]="'No se pudo cargar «' + titulo() + '».'" (reintentar)="reintentar.emit()" />
      }
      @case ('vacio') {
        <ng-content select="[vacio]">
          <app-estado-vacio titulo="Sin datos" texto="No hay nada que graficar en este periodo." />
        </ng-content>
      }
      @default {
        @if (descripcion()) {
          <p class="descripcion" [id]="id">{{ descripcion() }}</p>
        }
        <div class="dibujo" [attr.role]="imagen() ? 'img' : null" [attr.aria-label]="imagen() ? titulo() : null" [attr.aria-describedby]="imagen() && descripcion() ? id : null" [hidden]="comoTabla()">
          <ng-content />
        </div>
        @if (nota()) {
          <p class="nota-grafico">{{ nota() }}</p>
        }
        @if (comoTabla() && tabla(); as t) {
          <div class="marco" tabindex="0" role="region" [attr.aria-label]="titulo()">
            <table>
              <caption class="solo-lectores">{{ titulo() }}</caption>
              <thead>
                <tr>
                  @for (c of t.columnas; track c) {
                    <th scope="col">{{ c }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (f of t.filas; track $index) {
                  <tr>
                    @for (v of f; track $index) {
                      <td>{{ v }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
      }
    }
    <p class="fuente">Fuente: {{ fuente() }}{{ simulado() ? sufijoSimulado() : '' }}</p>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-5); }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--espacio-2); }
    p { margin: 0; }
    .dibujo { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; }
    .dibujo[hidden] { display: none; }
    .nota-grafico { color: var(--suave); }
    .marco { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: var(--espacio-2) var(--espacio-3); border-bottom: 1px solid var(--borde); font-variant-numeric: tabular-nums; }
    th { color: var(--suave); font-size: var(--letra-etiqueta); }
    .fuente { margin: auto 0 0; padding-top: var(--espacio-3); border-top: 1px solid var(--borde); color: var(--suave); font-size: var(--letra-etiqueta); }
  `,
})
export class TarjetaGrafico {
  readonly titulo = input.required<string>();
  readonly fuente = input.required<string>();
  readonly estado = input<EstadoDatos>('ok');
  readonly simulado = input(false);
  /** false cuando el cuerpo lleva texto que debe leerse, y no solo un dibujo. */
  readonly imagen = input(true);
  protected readonly sufijoSimulado = inject(Simulado).sufijoFuente;
  /** Lo que dice el gráfico, en una frase. */
  readonly descripcion = input('');
  /** Aclaración bajo el dibujo. */
  readonly nota = input('');
  readonly tabla = input<Tabla | null>(null);
  readonly reintentar = output<void>();
  protected readonly comoTabla = signal(false);
  protected readonly id = `grafico-${siguiente++}`;
}
