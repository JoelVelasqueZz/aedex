import { Component, input } from '@angular/core';

export type Ilustracion = 'reportes' | 'cola' | 'sin-red' | 'sin-resultados' | 'error';

const GOTA = 'M0 -14 C8 -4 12 2 12 8 A12 12 0 0 1 -12 8 C-12 2 -8 -4 0 -14 Z';

/**
 * Estado vacío: una ilustración de línea (todas llevan la gota de agua), un título que dice qué
 * pasa, una frase que dice qué hacer y, dentro, la acción.
 */
@Component({
  selector: 'ui-vacio',
  template: `
    <div class="ui-vacio">
      <svg viewBox="0 0 160 120" aria-hidden="true">
        <ellipse class="ui-ilustracion__suelo" cx="80" cy="106" rx="56" ry="8" />
        @switch (ilustracion()) {
          @case ('reportes') {
            <rect class="ui-ilustracion__linea" x="52" y="20" width="56" height="78" rx="8" />
            <rect class="ui-ilustracion__linea" x="68" y="14" width="24" height="12" rx="4" />
            <path class="ui-ilustracion__linea" d="M64 66H96M64 80H86" />
            <path class="ui-ilustracion__gota" [attr.d]="gota" transform="translate(80 46) scale(0.9)" />
          }
          @case ('cola') {
            <path class="ui-ilustracion__linea" d="M42 72L56 50H104L118 72V94H42Z" />
            <path class="ui-ilustracion__linea" d="M42 72H66L70 80H90L94 72H118" />
            <path class="ui-ilustracion__gota" [attr.d]="gota" transform="translate(80 32)" />
          }
          @case ('sin-red') {
            <path class="ui-ilustracion__linea" d="M52 60A40 40 0 0 1 108 60M64 73A24 24 0 0 1 96 73" />
            <path class="ui-ilustracion__gota" [attr.d]="gota" transform="translate(80 88) scale(0.8)" />
            <path class="ui-ilustracion__linea" d="M50 28L110 96" />
          }
          @case ('sin-resultados') {
            <circle class="ui-ilustracion__linea" cx="70" cy="52" r="28" />
            <path class="ui-ilustracion__linea" d="M90 72L114 96" />
            <path class="ui-ilustracion__gota" [attr.d]="gota" transform="translate(70 52)" />
          }
          @case ('error') {
            <path class="ui-ilustracion__gota" [attr.d]="gota" transform="translate(80 54) scale(2.6)" />
            <path class="ui-ilustracion__linea" d="M72 52L82 62L74 70L84 82" />
          }
        }
      </svg>
      <h2>{{ titulo() }}</h2>
      <p>{{ texto() }}</p>
      <ng-content />
    </div>
  `,
})
export class UiVacio {
  readonly ilustracion = input<Ilustracion>('reportes');
  readonly titulo = input.required<string>();
  readonly texto = input('');
  protected readonly gota = GOTA;
}
