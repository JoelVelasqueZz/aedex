import { Component, computed, input } from '@angular/core';

/** Círculo con las iniciales del nombre. */
@Component({
  selector: 'ui-avatar',
  template: '{{ iniciales() }}',
  host: { class: 'ui-avatar', 'aria-hidden': 'true' },
})
export class UiAvatar {
  readonly nombre = input.required<string>();
  protected readonly iniciales = computed(() =>
    this.nombre()
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0].toUpperCase())
      .join(''),
  );
}

/** Barra de avance, de 0 a 1. */
@Component({
  selector: 'ui-progreso',
  template: '<span [style.width.%]="porcentaje()"></span>',
  host: {
    class: 'ui-progreso',
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'porcentaje()',
    '[attr.aria-label]': 'etiqueta()',
  },
})
export class UiProgreso {
  readonly valor = input.required<number>();
  readonly etiqueta = input('Avance');
  protected readonly porcentaje = computed(() => Math.round(Math.min(1, Math.max(0, this.valor())) * 100));
}
