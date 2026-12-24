import { AlertController } from '@ionic/angular';
import { Posicion } from '../core/geo';
import { Reporte, TIPOS_CRIADERO, TipoCriadero } from './reporte';

export interface Correccion {
  tipo: TipoCriadero;
  /** true: medir de nuevo la ubicación; false: dejar la que ya tenía el reporte. */
  ubicar: boolean;
}

/** Pregunta qué cambiar de un reporte devuelto: el tipo de criadero y si se vuelve a marcar el lugar. */
export async function pedirCorreccion(alertas: AlertController, r: Reporte): Promise<Correccion | undefined> {
  let tipo: TipoCriadero = r.tipo_criadero;
  const alerta = await alertas.create({
    header: 'Corregir reporte',
    message: 'Elige qué tiene agua acumulada. Puedes volver a marcar tu ubicación actual.',
    inputs: TIPOS_CRIADERO.map((t) => ({ type: 'radio' as const, label: t.texto, value: t.valor, checked: t.valor === r.tipo_criadero, handler: () => void (tipo = t.valor) })),
    buttons: [
      { text: 'Cancelar', role: 'cancel' },
      { text: 'Guardar y usar mi ubicación', role: 'ubicar' },
      { text: 'Guardar', role: 'guardar' },
    ],
  });
  await alerta.present();
  const { role } = await alerta.onDidDismiss();
  return role === 'guardar' || role === 'ubicar' ? { tipo, ubicar: role === 'ubicar' } : undefined;
}

/** El cuerpo del PUT: el reporte tal como estaba, con lo corregido encima. */
export function cuerpoCorreccion(r: Reporte, c: Correccion, nueva?: Posicion) {
  return {
    tipo_criadero: c.tipo,
    ubicacion: c.ubicar && nueva ? nueva : r.ubicacion,
    ...(r.canton && { canton: r.canton }),
    ...(r.publicar_foto !== undefined && { publicar_foto: r.publicar_foto }),
    // Con una ubicación nueva (GPS) la marca se quita; si se deja la anterior, se conserva
    ...(r.ubicacion_aproximada && !(c.ubicar && nueva) && { ubicacion_aproximada: true }),
    ...(r.version && { version: r.version }),
  };
}
