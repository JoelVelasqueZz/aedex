import { Injectable, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { LocalNotifications, ScheduleOptions } from '@capacitor/local-notifications';
import { Preferences } from '@capacitor/preferences';
import type { OpcionSegmento } from '../ui';

/** Día de la semana como lo pide el plugin: 1 domingo, 2 lunes... 7 sábado. */
export interface PlanRecordatorio {
  dia: number;
  hora: number;
  minuto: number;
}

export const PLAN_PREDETERMINADO: PlanRecordatorio = { dia: 1, hora: 9, minuto: 0 };
export const ID_RECORDATORIO = 4101;

/** Las tres horas entre las que se elige: un aviso a la mañana, a la tarde o a la noche. */
export const HORAS: (OpcionSegmento & { hora: number })[] = [
  { valor: 'manana', etiqueta: 'Mañana', hora: 9 },
  { valor: 'tarde', etiqueta: 'Tarde', hora: 16 },
  { valor: 'noche', etiqueta: 'Noche', hora: 19 },
];

export const DIAS: { valor: string; etiqueta: string }[] = [
  { valor: '2', etiqueta: 'Lun' }, { valor: '3', etiqueta: 'Mar' }, { valor: '4', etiqueta: 'Mié' },
  { valor: '5', etiqueta: 'Jue' }, { valor: '6', etiqueta: 'Vie' }, { valor: '7', etiqueta: 'Sáb' }, { valor: '1', etiqueta: 'Dom' },
];

/**
 * La programación: un aviso por semana. No pide la alarma exacta (el sistema puede adelantarlo o
 * retrasarlo unos minutos) y por eso nunca llega a decir una hora «en punto».
 */
export function opcionesRecordatorio(plan: PlanRecordatorio): ScheduleOptions {
  return {
    notifications: [
      {
        id: ID_RECORDATORIO,
        title: 'Revisa tu patio',
        body: 'Unos minutos bastan: vacía y tapa los recipientes con agua.',
        schedule: { on: { weekday: plan.dia, hour: plan.hora, minute: plan.minuto }, allowWhileIdle: false },
        // Por defecto el plugin pide la alarma exacta y lleva a «Alarmas y recordatorios»
        isExactNotification: false,
      },
    ],
  };
}

/** Lo que se exporta del recordatorio: activo, día y franja horaria. */
export function resumenRecordatorio(plan: PlanRecordatorio | null): { activo: boolean; dia?: string; franja?: string; hora?: string } {
  if (!plan) return { activo: false };
  const hora = `${String(plan.hora).padStart(2, '0')}:${String(plan.minuto).padStart(2, '0')}`;
  return {
    activo: true,
    dia: ['', 'Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'][plan.dia],
    franja: HORAS.find((h) => h.hora === plan.hora)?.etiqueta,
    hora,
  };
}

export const planValido = (p: unknown): p is PlanRecordatorio => {
  const x = p as PlanRecordatorio;
  return !!x && Number.isInteger(x.dia) && x.dia >= 1 && x.dia <= 7 && Number.isInteger(x.hora) && x.hora >= 0 && x.hora <= 23 && Number.isInteger(x.minuto) && x.minuto >= 0 && x.minuto <= 59;
};

const CLAVE = 'recordatorio-patio';

export type ResultadoRecordatorio = 'activado' | 'sin-permiso' | 'no-disponible';

/** El recordatorio semanal. Solo en Android: en el navegador no se programa nada. */
@Injectable({ providedIn: 'root' })
export class Recordatorio {
  readonly disponible = Capacitor.isNativePlatform();
  readonly plan = signal<PlanRecordatorio | null>(null);

  async cargar(): Promise<void> {
    try {
      const p = JSON.parse((await Preferences.get({ key: CLAVE })).value ?? 'null');
      this.plan.set(planValido(p) ? p : null);
    } catch {
      this.plan.set(null);
    }
  }

  async activar(plan: PlanRecordatorio): Promise<ResultadoRecordatorio> {
    if (!this.disponible) return 'no-disponible';
    const permiso = await LocalNotifications.requestPermissions();
    if (permiso.display !== 'granted') return 'sin-permiso';
    // Una sola programación: la nueva reemplaza a la anterior
    await LocalNotifications.cancel({ notifications: [{ id: ID_RECORDATORIO }] });
    await LocalNotifications.schedule(opcionesRecordatorio(plan));
    this.plan.set(plan);
    await Preferences.set({ key: CLAVE, value: JSON.stringify(plan) });
    return 'activado';
  }

  async desactivar(): Promise<void> {
    if (this.disponible) await LocalNotifications.cancel({ notifications: [{ id: ID_RECORDATORIO }] });
    this.plan.set(null);
    await Preferences.remove({ key: CLAVE });
  }
}
