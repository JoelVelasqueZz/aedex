import { Component, computed, input } from '@angular/core';

/** Un solo juego de iconos propios: rejilla de 24, trazo de 1,5 px. */
const TRAZOS = {
  sol: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  luna: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  sistema: 'M4 5h16v11H4zM9 20h6M12 16v4',
  elegido: 'm5 12 5 5 9-10',
  resumen: 'M4 13h6V4H4zM14 9h6V4h-6zM14 20h6v-7h-6zM4 20h6v-3H4z',
  pronostico: 'M3 3v18h18M7 15l4-4 3 3M16 12l2-2 3-3',
  mapa: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  ovitrampas: 'M5 9h14l-2 11H7zM5 9c0-2 3-4 7-4s7 2 7 4M9 14h6',
  inspecciones: 'M9 4h6v3H9zM9 5H5v15h14V5h-4M9 13l2 2 4-4',
  alertas: 'M12 3 2 20h20zM12 10v4M12 17v.01',
  capas: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5',
  filtros: 'M3 5h18l-7 8v6l-4-2v-4z',
  herramientas: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  leyenda: 'M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7v.01',
  buscar: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4',
  usuario: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6',
  usuarios: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 14c3 0 4 3 4 6',
  ajustes: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  salir: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  cerrar: 'M6 6l12 12M18 6 6 18',
  abajo: 'm6 9 6 6 6-6',
  sube: 'M12 19V5M6 11l6-6 6 6',
  baja: 'M12 5v14M6 13l6 6 6-6',
  igual: 'M5 9h14M5 15h14',
  reintentar: 'M20 12a8 8 0 1 1-2.5-5.8M20 4v4h-4',
} as const;
export type NombreIcono = keyof typeof TRAZOS;

@Component({
  selector: 'app-icono',
  template: `
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.5"
      stroke-linecap="round"
      stroke-linejoin="round"
      focusable="false"
      [attr.aria-hidden]="etiqueta() ? null : 'true'"
      [attr.role]="etiqueta() ? 'img' : null"
      [attr.aria-label]="etiqueta() || null"
    >
      <path [attr.d]="trazo()" />
    </svg>
  `,
  styles: `:host { display: inline-flex; flex: none; width: 1.25em; height: 1.25em; } svg { width: 100%; height: 100%; }`,
})
export class Icono {
  readonly nombre = input.required<NombreIcono>();
  /** Solo si el icono es lo único que dice algo; si no, queda oculto a lectores. */
  readonly etiqueta = input('');
  protected readonly trazo = computed(() => TRAZOS[this.nombre()]);
}
