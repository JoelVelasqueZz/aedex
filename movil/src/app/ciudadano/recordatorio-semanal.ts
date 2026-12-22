import { Component, computed, inject, signal } from '@angular/core';
import { mensajeError } from '../core/mensajes';
import { Permisos } from '../core/permisos';
import { UiBanner, UiChip, UiInterruptor, UiSegmentos, UiTarjeta } from '../ui';
import { DIAS, HORAS, PLAN_PREDETERMINADO, PlanRecordatorio, Recordatorio } from './recordatorio';

/** Activar, día y hora del recordatorio semanal (el mismo de «Mi patio»), para la pantalla Más. */
@Component({
  selector: 'app-recordatorio-semanal',
  imports: [UiBanner, UiChip, UiInterruptor, UiSegmentos, UiTarjeta],
  template: `
    <ui-tarjeta>
      @if (!recordatorio.disponible) {
        <ui-chip icono="phone-portrait-outline">Solo en Android</ui-chip>
        <p class="ui-texto ui-suave">En el navegador no se pueden programar avisos. En el teléfono, la app te recuerda una vez por semana.</p>
      } @else {
        <ui-interruptor titulo="Recordatorio semanal" detalle="Un aviso para revisar tu patio" icono="notifications-outline" [marcado]="activo()" (marcadoChange)="alternar($event)" />
        @if (recordatorio.plan(); as p) {
          <ui-segmentos etiqueta="Día" [opciones]="dias" [valor]="'' + p.dia" (valorChange)="cambiarDia($event)" />
          <ui-segmentos etiqueta="Momento del día" [opciones]="horas" [valor]="momento()" (valorChange)="cambiarHora($event)" />
          <p class="ui-texto ui-suave">El sistema puede adelantar o retrasar el aviso unos minutos.</p>
        }
        @if (sinPermiso()) {
          <ui-banner tono="alerta" titulo="Sin permiso para avisarte" accion="Abrir ajustes" (accionar)="abrirAjustes()">Sin las notificaciones activadas, AEDEX no puede mostrarte el recordatorio. Actívalas en los ajustes de notificaciones de la app.</ui-banner>
        }
        @if (error()) {
          <ui-banner tono="error">{{ error() }}</ui-banner>
        }
      }
    </ui-tarjeta>
  `,
})
export class RecordatorioSemanal {
  protected readonly recordatorio = inject(Recordatorio);
  private readonly permisos = inject(Permisos);
  protected readonly dias = DIAS;
  protected readonly horas = HORAS;
  protected readonly activo = signal(false);
  protected readonly sinPermiso = signal(false);
  protected readonly error = signal('');
  protected readonly momento = computed(() => HORAS.find((h) => h.hora === this.recordatorio.plan()?.hora)?.valor ?? 'manana');

  constructor() {
    void this.recordatorio.cargar().then(() => this.activo.set(!!this.recordatorio.plan()));
  }

  protected async alternar(activo: boolean): Promise<void> {
    this.sinPermiso.set(false);
    this.activo.set(activo);
    if (!activo) return this.recordatorio.desactivar();
    await this.programar(PLAN_PREDETERMINADO);
  }

  protected async abrirAjustes(): Promise<void> {
    try {
      await this.permisos.abrirAjustesDeNotificaciones();
    } catch (e) {
      this.error.set(mensajeError(e));
    }
  }

  protected cambiarDia(valor: string): Promise<void> {
    return this.programar({ ...(this.recordatorio.plan() ?? PLAN_PREDETERMINADO), dia: Number(valor) });
  }

  protected cambiarHora(valor: string): Promise<void> {
    const hora = HORAS.find((h) => h.valor === valor)?.hora ?? PLAN_PREDETERMINADO.hora;
    return this.programar({ ...(this.recordatorio.plan() ?? PLAN_PREDETERMINADO), hora, minuto: 0 });
  }

  private async programar(plan: PlanRecordatorio): Promise<void> {
    this.error.set('');
    try {
      const r = await this.recordatorio.activar(plan);
      this.sinPermiso.set(r === 'sin-permiso');
      this.activo.set(r === 'activado');
    } catch (e) {
      this.activo.set(!!this.recordatorio.plan());
      this.error.set(`No se pudo programar el recordatorio. ${mensajeError(e)}`);
    }
  }
}
