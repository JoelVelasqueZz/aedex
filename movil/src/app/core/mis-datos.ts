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
}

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
      ...(e.reportes ? { mis_reportes: e.reportes } : {}),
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
