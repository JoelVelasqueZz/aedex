/** Cortes de severidad: los entrega notification-service (GET /api/notificaciones/umbrales). */
export interface Umbrales {
  media: number;
  alta: number;
}

export type Severidad = 'BAJA' | 'MEDIA' | 'ALTA';

export function severidad(huevos: number, u: Umbrales | null): Severidad | null {
  if (!u || huevos <= 0) return null;
  return huevos >= u.alta ? 'ALTA' : huevos >= u.media ? 'MEDIA' : 'BAJA';
}

/** Lado del símbolo en píxeles. */
export const TAMANOS: Record<Severidad, number> = { BAJA: 13, MEDIA: 17, ALTA: 22 };
const SIN_SEVERIDAD = 16;
/** La ovitrampa asoma alrededor del foco, que está en el mismo punto. */
const HALO = 7;
const VACIA = 11;

export function simbolo(capa: 'focos' | 'ovitrampas', huevos: number, u: Umbrales | null) {
  const sev = severidad(huevos, u);
  const titulo = huevos > 0 ? `${huevos} huevos${sev ? `, severidad ${sev.toLowerCase()}` : ''}` : 'sin focos';
  const base = `punto punto-${capa}`;
  if (capa === 'ovitrampas' && huevos <= 0) return { tamano: VACIA, clase: `${base} vacia`, titulo };
  const tamano = (sev ? TAMANOS[sev] : SIN_SEVERIDAD) + (capa === 'ovitrampas' ? HALO : 0);
  return { tamano, clase: sev ? `${base} sev-${sev.toLowerCase()}` : base, titulo };
}
