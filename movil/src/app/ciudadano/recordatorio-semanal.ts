import { Component, computed, inject, signal } from '@angular/core';
import { mensajeError } from '../core/mensajes';
import { Permisos } from '../core/permisos';
import { UiBanner, UiInterruptor, UiSegmentos } from '../ui';
import { DIAS, HORAS, PLAN_PREDETERMINADO, PlanRecordatorio, Recordatorio } from './recordatorio';

/** Activar, día y hora del recordatorio semanal (uno solo en la app), para «Mi patio» y para Más. */
@Component({
  selector: 'app-recordatorio-semanal',
  imports: [UiBanner, UiInterruptor, UiSegmentos],
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--espacio-3); }
    ui-segmentos { display: block; }
  `,
  template: `
    @if (!recordatorio.disponible) {
      <p class="ui-texto ui-suave">Solo en Android: en el teléfono, la app te recuerda una vez por semana que revises tu patio.</p>
    } @else {
      <div class="ui-lista"><ui-interruptor titulo="Recordatorio semanal" detalle="Un aviso para revisar tu patio" [marcado]="activo()" (marcadoChange)="alternar($event)" /></div>
      @if (recordatorio.plan(); as p) {
        <ui-segmentos etiqueta="Día del recordatorio" [opciones]="dias" [valor]="'' + p.dia" (valorChange)="cambiarDia($event)" />
        <ui-segmentos etiqueta="Momento del día" [opciones]="horas" [valor]="momento()" (valorChange)="cambiarHora($event)" />
        <p class="ui-texto ui-suave">Te avisaremos cerca de las {{ p.hora }}:00. El sistema puede adelantarlo o retrasarlo unos minutos.</p>
      }
      @if (sinPermiso()) {
        <ui-banner titulo="Sin permiso para avisarte" accion="Abrir ajustes" (accionar)="abrirAjustes()">Activa las notificaciones de AEDEX en los ajustes del teléfono.</ui-banner>
      }
      @if (error()) {
        <ui-banner tono="error">{{ error() }}</ui-banner>
      }
    }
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
