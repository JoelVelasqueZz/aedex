import type { Reporte } from '../ciudadano/reporte';
import type { ValoresAjustes } from './ajustes';
import type { ValoresPreferencias } from './preferencias';

export interface EntradaExportacion {
  version: string;
  fecha: Date;
  usuario: { email: string; rol: string };
  canton: string | null;
  ajustes: ValoresAjustes;
  preferencias: ValoresPreferencias;
  /** Solo ciudadanía: sus reportes tal como los guarda el servidor (sin autor). */
  reportes: Reporte[] | null;
  /** Inspecciones o reportes que aún no salieron del teléfono. */
  sinEnviar: number;
  /** Solo ciudadanía: el recordatorio semanal tal como está en el teléfono. */
  recordatorio?: ResumenRecordatorio;
  /** Solo ciudadanía: la lista de «Mi patio» de esta semana. */
  patio?: ResumenPatio;
}

export interface ResumenRecordatorio {
  activo: boolean;
  dia?: string;
  franja?: string;
  hora?: string;
}

export interface ResumenPatio {
  /** El domingo en que empieza la semana. */
  semana: string;
  completa: boolean;
  semanasCompletas: number;
  items: { id: string; texto: string; hecho: boolean }[];
}

/** Siempre dice si la foto se podría publicar: sin el campo, el servidor entiende que sí. */
const conPublicarFoto = (r: Reporte): Reporte => ({ ...r, publicar_foto: r.publicar_foto !== false });

/**
 * Lo que la app sabe de la persona, en un JSON legible. No incluye el token, ni contraseñas,
 * ni datos de otras personas.
 */
export function armarExportacion(e: EntradaExportacion): string {
  return JSON.stringify(
    {
      generado_por: `AEDEX ${e.version}`,
      fecha: e.fecha.toISOString(),
      cuenta: { correo: e.usuario.email, rol: e.usuario.rol },
      canton_elegido: e.canton,
      preferencias_del_telefono: { ...e.ajustes, ...e.preferencias },
      pendientes_de_envio: e.sinEnviar,
      ...(e.recordatorio ? { recordatorio_semanal: e.recordatorio } : {}),
      ...(e.patio
        ? { mi_patio: { semana: e.patio.semana, lista_completa: e.patio.completa, semanas_completas: e.patio.semanasCompletas, lista: e.patio.items.map((i) => ({ id: i.id, texto: i.texto, hecho: i.hecho })) } }
        : {}),
      ...(e.reportes ? { mis_reportes: e.reportes.map(conPublicarFoto) } : {}),
    },
    null,
    2,
  );
}

export function nombreExportacion(fecha: Date): string {
  return `aedex-mis-datos-${fecha.toISOString().slice(0, 10)}.json`;
}

/** 1536 → «1,5 KB». Con coma decimal, como el resto de la app. */
export function textoBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  const unidades = ['B', 'KB', 'MB', 'GB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < unidades.length - 1) {
    v /= 1024;
    i++;
  }
  const t = i === 0 || v >= 100 ? Math.round(v).toString() : v.toFixed(1).replace('.', ',');
  return `${t} ${unidades[i]}`;
}
