import { EstadoTrampa } from './progreso';

const SIGNOS: Record<EstadoTrampa, string> = { PENDIENTE: '', VISITADA: '✓', RECHAZADA: '!' };

const escapar = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Solo el número: qué cuenta lo dicen la lista de abajo y el nombre accesible del marcador. */
export const grupoHtml = (cuantas: number): string => `<span class="vt-grupo">${cuantas}</span>`;

/** Marcador con forma (círculo, cuadro, rombo), signo y nombre: no depende solo del color. */
export function marcadorHtml(estado: EstadoTrampa, nombre: string): string {
  return (
    `<span class="vt-marca vt-marca--${estado.toLowerCase()}"><span>${SIGNOS[estado]}</span></span>` +
    `<span class="vt-marca__nombre">${escapar(nombre)}</span>`
  );
}
