import type { EstadoLectura } from './tipos';

/** Cortes de severidad: los mismos que usan las alertas (GET /api/notificaciones/umbrales). */
export interface Umbrales {
  media: number;
  alta: number;
}

export type Severidad = 'BAJA' | 'MEDIA' | 'ALTA';

export function severidad(huevos: number, u: Umbrales | null): Severidad | null {
  if (!u || huevos <= 0) return null;
  return huevos >= u.alta ? 'ALTA' : huevos >= u.media ? 'MEDIA' : 'BAJA';
}

/** Ancho del marcador de un foco, en píxeles: dentro va la cifra de huevos. */
export const TAMANOS: Record<Severidad, number> = { BAJA: 28, MEDIA: 32, ALTA: 38 };
const SIN_SEVERIDAD = 30;
/** La ovitrampa queda bajo la punta del marcador. */
const OVITRAMPA = 14;

export const TEXTO_LECTURA: Record<EstadoLectura, string> = {
  'con-huevos': 'con huevos',
  'sin-huevos': 'leída sin huevos',
  'sin-lectura': 'sin lectura',
  desconocida: 'sin lectura conocida',
};

export function simbolo(capa: 'focos' | 'ovitrampas', huevos: number, u: Umbrales | null, lectura: EstadoLectura = 'desconocida') {
  const sev = severidad(huevos, u);
  const titulo = huevos > 0 ? `${huevos} huevos${sev ? `, severidad ${sev.toLowerCase()}` : ''}` : TEXTO_LECTURA[lectura];
  const base = `punto punto-${capa}`;
  if (capa === 'ovitrampas' && huevos <= 0) return { tamano: OVITRAMPA, clase: `${base} vacia ${lectura}`, titulo };
  const tamano = capa === 'ovitrampas' ? OVITRAMPA : sev ? TAMANOS[sev] : SIN_SEVERIDAD;
  return { tamano, clase: sev ? `${base} sev-${sev.toLowerCase()}` : base, titulo };
}

const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2, useGrouping: false });
export const formatear = (n: number) => numero.format(n);
