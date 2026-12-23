import { Component, computed, inject, input, model, output, signal } from '@angular/core';
import { Simulado } from '../core/simulado';
import { Esqueleto } from './esqueleto';
import { EstadoError } from './estado-error';
import { EstadoVacio } from './estado-vacio';
import { Icono } from './icono';
import type { EstadoDatos } from './tarjeta-indicador';

export interface Tabla {
  columnas: string[];
  filas: (string | number)[][];
}

let siguiente = 0;

/** Marco de un gráfico: el dibujo se proyecta dentro, con su descripción y la misma información en tabla. */
@Component({
  selector: 'app-tarjeta-grafico',
  imports: [Esqueleto, EstadoError, EstadoVacio, Icono],
  host: { '[class.plegable]': 'plegable()', '[class.abierta]': 'abierta()' },
  template: `
    <header (click)="plegable() && alternar($event)">
      <h2 class="sobretitulo">@if (plegable()) {<button type="button" class="plegar" [attr.aria-expanded]="abierta()" [attr.aria-controls]="id + '-cuerpo'">{{ titulo() }}</button>} @else {{{ titulo() }}}</h2>
      @if (plegable()) {
        <span class="resumen">{{ enUnaLinea() }}</span>
        <app-icono class="flecha" nombre="abajo" />
      }
      <div class="herramientas" [hidden]="!visible()">
        <ng-content select="[cabecera]" />
        @if ((tabla() || tablaPropia()) && estado() === 'ok') {
          <button type="button" class="alternar" (click)="comoTabla.set(!comoTabla())">{{ comoTabla() ? 'Ver como gráfico' : 'Ver como tabla' }}</button>
        }
      </div>
    </header>
    <div class="cuerpo" [id]="id + '-cuerpo'" [hidden]="!visible()">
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
        @if (comoTabla() && tablaPropia()) {
          <ng-content select="[enTabla]" />
        } @else if (comoTabla() && tabla(); as t) {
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
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-l); box-shadow: var(--sombra); padding: var(--espacio-5); }
    h2.sobretitulo { color: var(--titulo); font-family: var(--fuente-titulo); font-size: var(--letra-subtitulo); }
    .alternar { border-color: transparent; background: transparent; color: var(--acento-texto); }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--espacio-2); }
    .cuerpo { display: flex; flex: 1; flex-direction: column; gap: var(--espacio-4); min-width: 0; }
    .herramientas { display: flex; flex-wrap: wrap; align-items: center; gap: var(--espacio-2); }
    .cuerpo[hidden], .herramientas[hidden] { display: none; }
    p { margin: 0; }
    /* Plegable: una fila con su resumen que se abre en el sitio */
    :host(.plegable) { gap: 0; padding: 0; background: none; border: 0; border-top: 1px solid var(--borde); border-radius: 0; box-shadow: none; }
    :host(.plegable) header { position: relative; display: grid; grid-template-columns: minmax(200px, 1fr) minmax(0, 2fr) auto; min-height: 64px; cursor: pointer; padding: var(--espacio-2) var(--espacio-3); border-radius: var(--radio-s); transition: background-color var(--transicion); }
    .plegar { padding: 0; border: 0; background: none; color: inherit; text-align: left; }
    :host(.plegable) header:has(.plegar:focus-visible) { outline: 3px solid var(--acento-texto); }
    .plegar:focus-visible { outline: none; }
    .resumen { color: var(--suave); }
    .flecha { color: var(--suave); transition: rotate var(--transicion); }
    :host(.abierta) .flecha { rotate: 180deg; }
    :host(.plegable) .herramientas { grid-column: 1 / -1; z-index: 1; padding: var(--espacio-2) 0; }
    :host(.plegable) .cuerpo { padding: 0 var(--espacio-3) var(--espacio-5); animation: abrir 300ms cubic-bezier(0.16, 1, 0.3, 1); }
    @keyframes abrir { from { opacity: 0; translate: 0 -8px; } }
    @media (hover: hover) { :host(.plegable) header:hover { background: var(--acento-fondo); } }
    @media (max-width: 640px) { :host(.plegable) header { grid-template-columns: minmax(0, 1fr) auto; } .resumen { grid-row: 2; grid-column: 1 / -1; } }
    .dibujo { display: flex; flex-direction: column; gap: var(--espacio-4); min-width: 0; }
    .dibujo[hidden] { display: none; }
    .nota-grafico { color: var(--suave); }
    .marco { overflow-x: auto; }
    table { width: 100%; border-collapse: collapse; }
    th, td { text-align: left; padding: var(--espacio-2) var(--espacio-3); border-bottom: 1px solid var(--borde); font-variant-numeric: tabular-nums; }
    th { color: var(--suave); font-size: var(--letra-etiqueta); }
    .fuente { margin: auto 0 0; color: var(--suave); font-size: var(--letra-etiqueta); }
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
  /** La tabla la pone quien usa la tarjeta, con el atributo `enTabla`. */
  readonly tablaPropia = input(false);
  /** Se muestra como una fila con `resumen` y se abre al pedirlo. */
  readonly plegable = input(false);
  readonly resumen = input('');
  readonly abierta = model(false);
  protected readonly visible = computed(() => !this.plegable() || this.abierta());
  protected readonly enUnaLinea = computed(() => ({ cargando: 'Cargando…', error: 'No se pudo cargar', vacio: this.resumen() || 'Sin datos', ok: this.resumen() })[this.estado()]);
  readonly reintentar = output<void>();
  protected readonly comoTabla = signal(false);
  /**
   * Escucha la fila entera; el botón (ratón o teclado) llega aquí por propagación. No sirve estirar el
   * botón con un ::after: al pulsar se mueve 1 px, la zona se encoge y el navegador descarta el clic.
   */
  protected alternar(e: Event): void {
    if (!(e.target as Element).closest('.herramientas')) this.abierta.set(!this.abierta());
  }

  protected readonly id = `grafico-${siguiente++}`;
}
