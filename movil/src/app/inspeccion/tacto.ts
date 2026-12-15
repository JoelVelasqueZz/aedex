import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Lo decide el interruptor «Vibración» de Ajustes. */
let activo = true;

export const activarTacto = (valor: boolean) => {
  activo = valor;
};

/** El plugin, envuelto para poder sustituirlo en las pruebas (es un proxy). */
export const motor = {
  impacto: () => Haptics.impact({ style: ImpactStyle.Medium }),
  aviso: () => Haptics.notification({ type: NotificationType.Success }),
};

/** Vibración. Apagada en Ajustes, o en equipos sin vibrador (o sin permiso), no hace nada. */
export const vibrarLectura = () => (activo ? motor.impacto().catch(() => undefined) : Promise.resolve());
export const vibrarExito = () => (activo ? motor.aviso().catch(() => undefined) : Promise.resolve());
