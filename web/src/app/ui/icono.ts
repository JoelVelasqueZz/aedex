import { Component, computed, input } from '@angular/core';

/** Un solo juego de iconos propios: rejilla de 24, trazo de 1,7 px. */
const TRAZOS = {
  sol: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4',
  luna: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
  sistema: 'M4 5h16v11H4zM9 20h6M12 16v4',
  elegido: 'm5 12 5 5 9-10',
  resumen: 'M3 17.5C6.5 15 7 6 11 6c3.6 0 4.2 7.5 10 11.5M3 21h18M15.5 5c1.9 1.2 2.5 4 3.7 6',
  pronostico: 'M3 3v18h18M7 15l4-4 3 3M16 12l2-2 3-3',
  mapa: 'M9 4 3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14',
  ovitrampas: 'M4.5 9h15l-1.7 11.5H6.2zM5.5 9C6 5.5 8.5 3.5 12 3.5s6 2 6.5 5.5M7.5 14c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0',
  inspecciones: 'M9 4h6v3H9zM9 5H5v15h14V5h-4M9 13l2 2 4-4',
  reportes: 'M5 21V4h12.5l-2.5 4 2.5 4H5',
  alertas: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15zM10 21.5h4M12 5V3',
  capas: 'm12 3 9 5-9 5-9-5zM3 13l9 5 9-5',
  filtros: 'M3 5h18l-7 8v6l-4-2v-4z',
  herramientas: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z',
  leyenda: 'M4 6h.01M4 12h.01M4 18h.01M9 6h11M9 12h11M9 18h11',
  info: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 11v6M12 7v.01',
  buscar: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4',
  usuario: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-4 4-6 8-6s7 2 8 6',
  usuarios: 'M9 5a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM3 20c0-4 3-6 6-6s6 2 6 6M16 5a3 3 0 0 1 0 6M17 14c3 0 4 3 4 6',
  tecnicos: 'M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM2.5 21c.9-4 3.2-6 6.5-6 1.2 0 2.2.2 3.1.7M18 21.5c2.3-2.4 3.5-4.1 3.5-5.7a3.5 3.5 0 1 0-7 0c0 1.6 1.2 3.3 3.5 5.7zM18 15.6v.01',
  ajustes: 'M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4',
  salir: 'M14 4H5v16h9M10 12h11M17 8l4 4-4 4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  cerrar: 'M6 6l12 12M18 6 6 18',
  abajo: 'm6 9 6 6 6-6',
  sube: 'M12 19V5M6 11l6-6 6 6',
  baja: 'M12 5v14M6 13l6 6 6-6',
  igual: 'M5 9h14M5 15h14',
  adelante: 'm9 6 6 6-6 6',
  atras: 'm15 6-6 6 6 6',
  ubicacion: 'M12 21c4.5-5 7-8.2 7-11.5a7 7 0 1 0-14 0C5 12.8 7.5 16 12 21zM12 7a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  arriba: 'm6 15 6-6 6 6',
  paneles: 'M4 5h16v14H4zM10 5v14M10 14h10',
  pantalla: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  relieve: 'M2.5 19 9 7l4 7 2.5-4 6 9zM7 11l2 2 1.8-2.5',
  plano: 'M4 4h16v16H4zM4 14l6-3 4 3 6-4M10 4v7M14 14v6',
  gota: 'M12 3.5c3.5 4.3 6 7.2 6 10.5a6 6 0 1 1-12 0c0-3.3 2.5-6.2 6-10.5z',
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
      stroke-width="1.7"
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
