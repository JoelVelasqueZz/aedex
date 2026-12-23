import { Posicion, distanciaMetros } from '../core/geo';
import { UltimaLectura, diasDesde } from '../core/lecturas';
import { semanaDe } from '../core/semana';
import { Trampa } from '../core/trampas';
import { EstadoTrampa } from './progreso';

export interface Candidata {
  trampa: Trampa;
  /** Días desde la última lectura de cualquier persona; null si nunca se leyó y undefined si no se sabe. */
  dias: number | null | undefined;
  /** Ya cuenta en la cobertura de esta semana. */
  leidaEstaSemana: boolean;
  /** En metros; null sin ubicación. */
  metros: number | null;
}

/**
 * En qué orden conviene ir: con ubicación, la más cercana primero; sin ella, la que lleva más tiempo sin lectura
 * (las nunca leídas, delante). Van antes las que faltan por leer esta semana; luego las ya leídas en ella y, al
 * final, las que hoy leyó otra persona, para no repetir el viaje.
 */
export function enOrden(
  items: readonly { trampa: Trampa; estado: EstadoTrampa }[],
  lecturas: readonly UltimaLectura[],
  aqui: Posicion | null,
  ahora: Date,
): Candidata[] {
  const ultima = new Map(lecturas.map((l) => [l.objeto_id, diasDesde(l.ultima_lectura ?? null, ahora)]));
  const semana = semanaDe(ahora);
  const deEstaSemana = new Set(lecturas.filter((l) => l.ultima_lectura && semanaDe(new Date(l.ultima_lectura)) === semana).map((l) => l.objeto_id));
  const atraso = (c: Candidata) => (c.dias === null ? Infinity : (c.dias ?? -1));
  return items
    .filter((i) => i.estado === 'PENDIENTE')
    .map(({ trampa }) => {
      const [lng, lat] = trampa.ubicacion.coordinates;
      return { trampa, dias: ultima.get(trampa.objeto_id), leidaEstaSemana: deEstaSemana.has(trampa.objeto_id), metros: aqui && distanciaMetros(aqui, { lat, lng }) };
    })
    .sort(
      (a, b) =>
        Number(a.dias === 0) - Number(b.dias === 0) ||
        Number(a.leidaEstaSemana) - Number(b.leidaEstaSemana) ||
        (a.metros !== null && b.metros !== null ? a.metros - b.metros : atraso(b) - atraso(a)) ||
        (a.trampa.nombre ?? '').localeCompare(b.trampa.nombre ?? '', 'es'),
    );
}

/** Hacia dónde queda `b` desde `a`: grados desde el norte, en el sentido del reloj. */
export function rumbo(a: Posicion, b: Posicion): number {
  const rad = Math.PI / 180;
  const y = Math.sin((b.lng - a.lng) * rad) * Math.cos(b.lat * rad);
  const x = Math.cos(a.lat * rad) * Math.sin(b.lat * rad) - Math.sin(a.lat * rad) * Math.cos(b.lat * rad) * Math.cos((b.lng - a.lng) * rad);
  return (Math.atan2(y, x) / rad + 360) % 360;
}

const PUNTOS = ['norte', 'noreste', 'este', 'sureste', 'sur', 'suroeste', 'oeste', 'noroeste'];
export const puntoCardinal = (grados: number): string => PUNTOS[Math.round(grados / 45) % 8];
