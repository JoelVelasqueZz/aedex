import { Alerta, Regla } from '../../core/alertas-api';
import { desdeDia, hastaDia } from '../../core/fechas';
import { SeveridadAlerta } from '../../core/preferencias';

export interface FiltrosAlertas {
  /** Vacío: todas. */
  severidades: SeveridadAlerta[];
  regla: Regla | '';
  zona: string;
  desde: string;
  hasta: string;
}

export const FILTROS_VACIOS: FiltrosAlertas = { severidades: [], regla: '', zona: '', desde: '', hasta: '' };

export const REGLAS: Record<Regla, string> = {
  OVITRAMPA_POSITIVA: 'Ovitrampa positiva',
  CRIADERO_CON_HUEVOS: 'Criadero con huevos',
  ZONA_REINCIDENTE: 'Zona reincidente',
};

export function cumple(a: Alerta, f: FiltrosAlertas): boolean {
  const [desde, hasta, cuando] = [desdeDia(f.desde), hastaDia(f.hasta), new Date(a.ocurrida_en).toISOString()];
  return (
    (!f.severidades.length || f.severidades.includes(a.severidad)) &&
    (!f.regla || a.regla === f.regla) &&
    (!f.zona || a.zona_id === f.zona) &&
    (!desde || cuando >= desde) &&
    (!hasta || cuando < hasta)
  );
}

/** Por qué se generó, con los mismos cortes que usa el servidor (reglas.ts). */
export function motivo({ regla, severidad, ovitrampas }: Alerta, u: { media: number; alta: number } | null): string {
  if (regla === 'ZONA_REINCIDENTE') {
    return `${ovitrampas} ovitrampas distintas de la zona tuvieron huevos en menos de 7 días. Una zona reincidente es siempre crítica.`;
  }
  if (regla === 'CRIADERO_CON_HUEVOS') return 'Se encontraron huevos en un punto crítico o una vivienda: siempre es de severidad alta.';
  const base = 'Una inspección de ovitrampa registró huevos.';
  if (!u) return `${base} La severidad depende de cuántos se contaron.`;
  const tramo = {
    ALTA: `con ${u.alta} huevos o más es alta`,
    MEDIA: `entre ${u.media} y ${u.alta - 1} huevos es media`,
    BAJA: `con menos de ${u.media} huevos es baja`,
    CRITICA: '',
  }[severidad];
  return tramo ? `${base} La severidad es por cantidad: ${tramo}.` : base;
}
