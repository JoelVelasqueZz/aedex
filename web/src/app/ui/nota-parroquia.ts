import { Component, computed, inject, input } from '@angular/core';
import { Parroquias } from '../core/parroquias';

/** Lo que filtra la parroquia de la barra, dicho en la página: sin elegir ninguna no ocupa sitio. */
@Component({
  selector: 'app-nota-parroquia',
  template: `
    @if (parroquias.elegida(); as p) {
      <p class="suave" role="status">
        Solo {{ p.etiqueta }}, la {{ p.urbana ? 'parroquia urbana elegida en la barra (forma parte de su cabecera)' : 'parroquia elegida en la barra' }}.
        @if (sinOvitrampas()) {
          <strong>Sin ovitrampas.</strong>
        } @else if (texto()) {
          {{ texto() }}
        }
        <button type="button" class="enlace" (click)="parroquias.elegir('')">Ver todo el cantón</button>
      </p>
      @if (parroquias.trampasFallidas()) {
        <p class="aviso error" role="alert">No se pudo saber qué ovitrampas hay en la parroquia. <button type="button" (click)="parroquias.cargarTrampas()">Reintentar</button></p>
      }
    }
  `,
  styles: `
    p { margin: 0 0 var(--espacio-3); }
    .enlace { min-height: 0; padding: 0; border: 0; background: none; color: var(--acento-texto); text-decoration: underline; }
  `,
})
export class NotaParroquia {
  protected readonly parroquias = inject(Parroquias);
  readonly texto = input('');
  protected readonly sinOvitrampas = computed(() => this.parroquias.trampas()?.length === 0);
}
