import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications, ScheduleOptions } from '@capacitor/local-notifications';
import { Preferencias } from '../core/preferencias';

export const ID_AVISO_SIN_LECTURA = 4102;
/** Hora local del aviso: a primera hora de la jornada. */
export const HORA_AVISO = 8;

/** La próxima vez que sean las 8:00 (hoy si aún no pasaron, mañana si ya). */
export function proximaHora(ahora: Date, hora = HORA_AVISO): Date {
  const d = new Date(ahora);
  d.setHours(hora, 0, 0, 0);
  if (d.getTime() <= ahora.getTime()) d.setDate(d.getDate() + 1);
  return d;
}

/**
 * El aviso local: cuántas ovitrampas llevan más de N días sin lectura. Sin ninguna, no hay aviso.
 * Habla de trampas, nunca de personas ni de casos.
 */
export function opcionesAvisoSinLectura(cantidad: number, dias: number, ahora: Date): ScheduleOptions | null {
  if (cantidad <= 0) return null;
  const trampas = cantidad === 1 ? '1 ovitrampa lleva' : `${cantidad} ovitrampas llevan`;
  return {
    notifications: [
      {
        id: ID_AVISO_SIN_LECTURA,
        title: 'Ovitrampas por leer',
        body: `${trampas} más de ${dias} días sin lectura.`,
        schedule: { at: proximaHora(ahora), allowWhileIdle: false },
        // Sin alarma exacta: así el plugin no manda a «Alarmas y recordatorios»
        isExactNotification: false,
      },
    ],
  };
}

export type ResultadoAviso = 'activado' | 'sin-permiso' | 'no-disponible';

/**
 * Aviso al técnico de ovitrampas sin lectura. Se calcula cuando la app tiene la lista (al abrir
 * «Hoy») y queda programado para la próxima mañana; la app no corre nada en segundo plano.
 */
@Injectable({ providedIn: 'root' })
export class AvisoSinLectura {
  private readonly preferencias = inject(Preferencias);
  readonly disponible = Capacitor.isNativePlatform();
  /** Las que contó «Hoy» la última vez: solo las de lo que se está viendo. */
  private contadas?: number;

  async activar(todas: number, dias: number): Promise<ResultadoAviso> {
    if (!this.disponible) return 'no-disponible';
    const permiso = await LocalNotifications.requestPermissions();
    if (permiso.display !== 'granted') return 'sin-permiso';
    await this.preferencias.poner('avisoSinLectura', true);
    await this.sincronizar(this.contadas ?? todas, dias);
    return 'activado';
  }

  async desactivar(): Promise<void> {
    await this.preferencias.poner('avisoSinLectura', false);
    if (this.disponible) await LocalNotifications.cancel({ notifications: [{ id: ID_AVISO_SIN_LECTURA }] });
  }

  /** Reemplaza el aviso anterior por uno con la cuenta de ahora; sin trampas atrasadas, lo quita. */
  async sincronizar(cantidad: number, dias: number, ahora = new Date()): Promise<void> {
    this.contadas = cantidad;
    if (!this.disponible || !this.preferencias.avisoSinLectura()) return;
    try {
      if ((await LocalNotifications.checkPermissions()).display !== 'granted') return;
      await LocalNotifications.cancel({ notifications: [{ id: ID_AVISO_SIN_LECTURA }] });
      const opciones = opcionesAvisoSinLectura(cantidad, dias, ahora);
      if (opciones) await LocalNotifications.schedule(opciones);
    } catch {
      // Un aviso que no se programa no debe romper la pantalla
    }
  }
}
