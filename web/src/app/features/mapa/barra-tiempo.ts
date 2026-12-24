import { Component, computed, input, output } from '@angular/core';
import { Icono } from '../../ui/icono';
import { Eleccion, SemanaMapa } from './periodo';

/** Doce semanas a la vista: la altura es cuántos focos hubo, y tocar una lleva el mapa a esa semana. */
@Component({
  selector: 'app-barra-tiempo',
  imports: [Icono],
  template: `
    <button type="button" class="dias" [attr.aria-pressed]="elegida() === 'dias'" (click)="elegir.emit('dias')">Últimos 7 días</button>
    <button type="button" class="paso" aria-label="Semana anterior" [disabled]="!vecinas().antes" (click)="elegir.emit(vecinas().antes!)"><app-icono nombre="atras" /></button>
    <ol>
      @for (s of barras(); track s.desde) {
        <li>
          <button type="button" class="semana" [attr.aria-pressed]="s.desde === elegida()" [attr.aria-label]="s.dicho" [title]="s.dicho" (click)="elegir.emit(s.desde)">
            <span class="riel-barra"><span class="barra" [class.nada]="s.leidas === 0 && !s.focos" [style.height.%]="s.alto"></span></span>
            <span class="numero">{{ s.semana }}</span>
            @if (intervenciones().has(s.desde)) {
              <span class="accion" aria-hidden="true"></span>
            }
          </button>
        </li>
      }
    </ol>
    <button type="button" class="paso" aria-label="Semana siguiente" [disabled]="!vecinas().despues" (click)="elegir.emit(vecinas().despues!)"><app-icono nombre="adelante" /></button>
  `,
  styles: `
    :host { display: flex; align-items: center; gap: var(--espacio-2); min-width: 0; }
    button { border: 0; background: transparent; }
    .dias { flex: none; padding: 0 var(--espacio-3); font-weight: 600; white-space: nowrap; }
    .paso { flex: none; display: grid; place-items: center; width: 36px; padding: 0; }
    .paso:disabled { opacity: 0.3; }
    ol { container-type: inline-size; display: flex; flex: 1; gap: var(--espacio-1); min-width: 0; margin: 0; padding: 0; list-style: none; }
    li { flex: 1; min-width: 0; }
    .semana { display: flex; flex-direction: column; align-items: center; gap: var(--espacio-1); width: 100%; min-height: 60px; padding: var(--espacio-1) 0; border-radius: var(--radio-s); }
    .riel-barra { display: flex; align-items: flex-end; width: 100%; max-width: 26px; height: 44px; }
    .barra { width: 100%; min-height: 2px; background: var(--serie-tenue); transition: height 420ms cubic-bezier(0.16, 1, 0.3, 1), background-color var(--transicion); }
    .semana { position: relative; }
    .accion { position: absolute; top: 0; left: 50%; width: 9px; height: 9px; translate: -50% 0; rotate: 45deg; border: 1px solid var(--superficie); background: var(--titulo); }
    .barra.nada { height: 100% !important; background: var(--trama); opacity: 0.6; }
    .numero { color: var(--suave); font-size: var(--letra-detalle); line-height: 1; font-variant-numeric: tabular-nums; }
    button[aria-pressed='true'] { background: var(--acento-fondo); color: var(--acento-texto); }
    .semana[aria-pressed='true'] .barra { background: var(--serie-1); }
    .semana[aria-pressed='true'] .numero { color: var(--titulo); font-weight: 700; }
    /* Con poco ancho se numera una de cada dos, y siempre la elegida */
    @container (max-width: 330px) {
      li:nth-last-child(even) .semana:not([aria-pressed='true']) .numero { visibility: hidden; }
      li:has(+ li .semana[aria-pressed='true']) .numero, li:has(.semana[aria-pressed='true']) + li .numero { visibility: hidden; }
      .semana[aria-pressed='true'] .numero { visibility: visible; }
    }
    @media (hover: hover) { button:not(:disabled):hover { background: var(--acento-fondo); } }
    @media (max-width: 50em) { .paso { display: none; } .semana { min-height: 52px; } .riel-barra { height: 26px; } }
  `,
})
export class BarraTiempo {
  readonly semanas = input.required<SemanaMapa[]>();
  /** null: hay fechas puestas en Filtros. */
  readonly elegida = input.required<Eleccion | null>();
  /** Semanas (por su inicio) con alguna intervención simulada, y cuál. */
  readonly intervenciones = input<ReadonlyMap<number, string>>(new Map());
  readonly elegir = output<Eleccion>();

  protected readonly barras = computed(() => {
    const max = Math.max(1, ...this.semanas().map((s) => s.focos));
    return this.semanas().map((s) => ({
      ...s,
      alto: (s.focos / max) * 100,
      dicho: `Semana ${s.semana}: ${s.leidas === 0 && !s.focos ? 'sin lecturas' : `${s.focos} ${s.focos === 1 ? 'foco' : 'focos'}${s.leidas ? ` en ${s.leidas} leídas` : ''}`}${this.intervenciones().has(s.desde) ? `. Intervención simulada: ${this.intervenciones().get(s.desde)}` : ''}`,
    }));
  });
  /** También con las flechas del teclado, en modo sala. */
  mover(paso: -1 | 1): void {
    const destino = paso < 0 ? this.vecinas().antes : this.vecinas().despues;
    if (destino !== null) this.elegir.emit(destino);
  }

  protected readonly vecinas = computed(() => {
    const [lista, e] = [this.semanas(), this.elegida()];
    // Desde «últimos 7 días», atrás es la última semana completa
    const i = e === 'dias' || e === null ? lista.length : lista.findIndex((s) => s.desde === e);
    return { antes: lista[i - 1]?.desde ?? null, despues: lista[i + 1]?.desde ?? null };
  });
}
