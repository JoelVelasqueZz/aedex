import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

/** Vibración. En equipos sin vibrador (o sin permiso) no hace nada. */
export const vibrarLectura = () => Haptics.impact({ style: ImpactStyle.Medium }).catch(() => undefined);
export const vibrarExito = () => Haptics.notification({ type: NotificationType.Success }).catch(() => undefined);
