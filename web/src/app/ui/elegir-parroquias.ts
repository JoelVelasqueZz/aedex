import { Component, computed, inject, model, untracked } from '@angular/core';
import { Parroquia, Parroquias } from '../core/parroquias';
import { Esqueleto } from './esqueleto';
import { EstadoError } from './estado-error';

/** Casillas de parroquias, por cantón. Marcar una cabecera entera sustituye a sus parroquias urbanas. */
@Component({
  selector: 'app-elegir-parroquias',
  imports: [Esqueleto, EstadoError],
  template: `
    @if (cantones().length) {
      @for (c of cantones(); track c.nombre) {
        <details [open]="c.abierto">
          <summary>{{ c.nombre }} @if (cuantas(c.parroquias); as n) {<span class="suave">{{ n }} {{ n === 1 ? 'elegida' : 'elegidas' }}</span>}</summary>
          <ul>
            @for (p of c.parroquias; track p.codigo) {
              <li>
                <label><input #oficial type="checkbox" [checked]="elegidas().has(p.codigo)" (change)="alternar(p, oficial.checked)" />{{ p.urbanas.length ? p.nombre + ', toda la cabecera' : p.nombre }}</label>
                @if (p.urbanas.length) {
                  <ul>
                    @for (u of p.urbanas; track u.codigo) {
                      <li><label><input #urbana type="checkbox" [checked]="elegidas().has(u.codigo) || elegidas().has(p.codigo)" [disabled]="elegidas().has(p.codigo)" (change)="alternar(u, urbana.checked)" />{{ u.nombre }}</label></li>
                    }
                  </ul>
                }
              </li>
            }
          </ul>
        </details>
      }
    } @else if (parroquias.estado() === 'error') {
      <app-estado-error mensaje="No se pudieron cargar las parroquias." (reintentar)="parroquias.cargar()" />
    } @else {
      <app-esqueleto />
    }
  `,
  styles: `
    :host { display: block; }
    details { border-bottom: 1px solid var(--borde); }
    summary { display: flex; align-items: center; gap: var(--espacio-2); min-height: var(--control); color: var(--titulo); font-weight: 600; cursor: pointer; list-style: none; }
    summary::-webkit-details-marker { display: none; }
    summary::after { content: ''; width: 7px; height: 7px; margin: 0 var(--espacio-1) 0 auto; border: solid var(--suave); border-width: 0 2px 2px 0; rotate: 45deg; translate: 0 -2px; transition: rotate var(--transicion); }
    details[open] summary::after { rotate: 225deg; translate: 0 2px; }
    summary span { font-weight: 400; }
    ul { margin: 0; padding: 0 0 var(--espacio-2); list-style: none; }
    ul ul { padding: 0 0 0 var(--espacio-5); }
    label { display: flex; align-items: center; gap: var(--espacio-2); min-height: 36px; margin: 0; color: var(--texto); font-weight: 400; cursor: pointer; }
    @media (pointer: coarse) { label { min-height: var(--control); } }
  `,
})
export class ElegirParroquias {
  protected readonly parroquias = inject(Parroquias);
  /** Códigos elegidos, ordenados. */
  readonly seleccion = model<string[]>([]);
  protected readonly elegidas = computed(() => new Set(this.seleccion()));
  protected readonly cantones = computed(() => {
    // Solo al mostrarse: quitar la última de un cantón no debe cerrarlo mientras se está eligiendo
    const al = untracked(this.elegidas);
    const grupos = new Map<string, Parroquia[]>();
    for (const p of this.parroquias.lista()) grupos.set(p.canton, [...(grupos.get(p.canton) ?? []), p]);
    return [...grupos]
      .sort(([a], [b]) => a.localeCompare(b, 'es'))
      .map(([nombre, parroquias]) => ({ nombre, parroquias, abierto: parroquias.some((p) => al.has(p.codigo) || p.urbanas.some((u) => al.has(u.codigo))) }));
  });

  constructor() {
    void this.parroquias.cargar();
  }

  protected cuantas(lista: Parroquia[]): number {
    return lista.flatMap((p) => [p, ...p.urbanas]).filter((p) => this.elegidas().has(p.codigo)).length;
  }

  protected alternar(p: { codigo: string; urbanas?: { codigo: string }[] }, marcada: boolean): void {
    const quedan = new Set(this.seleccion());
    if (marcada) {
      quedan.add(p.codigo);
      p.urbanas?.forEach((u) => quedan.delete(u.codigo));
    } else quedan.delete(p.codigo);
    this.seleccion.set([...quedan].sort());
  }
}
