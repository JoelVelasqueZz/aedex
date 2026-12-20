import { Alerta } from '../mongo';

/** Lo que sale por la API, el SSE y Pub/Sub. Sin técnico, correo ni ubicación. */
export function vista({ _id, publicada, lote, semana, ocurrida_en, creada_en, ...a }: Alerta) {
  return {
    id: _id.toHexString(),
    ...a,
    mensaje: mensaje(a),
    ocurrida_en: ocurrida_en.toISOString(),
    creada_en: creada_en.toISOString(),
  };
}

export type AlertaPublica = ReturnType<typeof vista>;

function mensaje({ regla, huevos, ovitrampas }: Pick<Alerta, 'regla' | 'huevos' | 'ovitrampas'>): string {
  if (regla === 'ZONA_REINCIDENTE') return `${ovitrampas} ovitrampas con huevos en la zona en 7 días`;
  const cantidad = `${huevos} ${huevos === 1 ? 'huevo' : 'huevos'}`;
  return regla === 'OVITRAMPA_POSITIVA' ? `Ovitrampa con ${cantidad}` : `Criadero con ${cantidad}`;
}
