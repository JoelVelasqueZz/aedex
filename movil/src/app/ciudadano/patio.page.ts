import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { checkmarkCircleOutline, arrowBackOutline, ellipseOutline, phonePortraitOutline, ribbon, ribbonOutline, shareSocialOutline } from 'ionicons/icons';
import { ConfigMovilServicio } from '../core/config-movil';
import { mensajeError } from '../core/mensajes';
import { Permisos } from '../core/permisos';
import { UiBanner, UiBoton, UiChip, UiInterruptor, UiProgreso, UiSegmentos, UiTarjeta } from '../ui';
import { Patio } from './patio';
import { DIAS, HORAS, PLAN_PREDETERMINADO, PlanRecordatorio, Recordatorio } from './recordatorio';
import { compartirTarjeta, imagenTarjeta, textosTarjeta } from './tarjeta';

export { HORAS };

const textoHora = (h: number) => `${h}:00`;

/** Lista semanal del patio, recordatorio y tarjeta para compartir. Todo queda en el teléfono. */
@Component({
  selector: 'app-patio',
  imports: [IonContent, IonIcon, UiBanner, UiBoton, UiChip, UiInterruptor, UiProgreso, UiSegmentos, UiTarjeta],
  styles: `
    .vuelta { justify-self: start; margin-inline-start: calc(var(--espacio-3) * -1); }
    .grupo { display: grid; gap: var(--espacio-3); }
    .insignia { display: flex; align-items: center; gap: var(--espacio-3); }
    .insignia ion-icon { flex: none; font-size: var(--icono-l); }
    .insignia--no { color: var(--suave); }
  `,
  template: `
    <ion-content>
      <header class="ui-cabecera">
        <div>
          <button uiBoton variante="texto" type="button" class="vuelta" (click)="volver()">
            <ion-icon name="arrow-back-outline" aria-hidden="true" />Inicio
          </button>
          <h1>Mi patio</h1>
          <p>Una revisión por semana basta</p>
        </div>
      </header>
      <div class="ui-pagina">
        @if (error()) {
          <ui-banner tono="error" titulo="No se pudo">{{ error() }}</ui-banner>
        }

        <ui-tarjeta titulo="Esta semana">
          <ui-progreso [valor]="patio.hechos() / (patio.lista().length || 1)" etiqueta="Revisiones de esta semana" />
          <p class="ui-texto ui-suave">{{ patio.hechos() }} de {{ patio.lista().length }} hechas</p>
          <div class="grupo" role="group" aria-label="Qué revisar en el patio">
            @for (i of patio.lista(); track i.id) {
              <button type="button" role="checkbox" class="ui-fila" [attr.aria-checked]="patio.marcados().has(i.id)" (click)="patio.alternar(i.id)">
                <span class="ui-fila__icono"><ion-icon [name]="patio.marcados().has(i.id) ? 'checkmark-circle-outline' : 'ellipse-outline'" aria-hidden="true" /></span>
                <span class="ui-fila__texto"><span class="ui-fila__titulo">{{ i.texto }}</span></span>
              </button>
            }
          </div>
          @if (patio.hechos() > 0) {
            <button uiBoton variante="secundario" type="button" [disabled]="compartiendo()" (click)="compartir()">
              <ion-icon name="share-social-outline" aria-hidden="true" />Compartir mi revisión
            </button>
            <p class="ui-texto ui-suave">La imagen solo dice que revisaste tu patio: no lleva tu ubicación ni tu nombre.</p>
          }
        </ui-tarjeta>

        <ui-tarjeta titulo="Recordatorio semanal">
          @if (!recordatorio.disponible) {
            <ui-chip icono="phone-portrait-outline">Solo en Android</ui-chip>
            <p class="ui-texto ui-suave">En el navegador no se pueden programar avisos. En el teléfono, la app te recuerda una vez por semana.</p>
          } @else {
            <ui-interruptor titulo="Recordarme cada semana" [marcado]="activo()" (marcadoChange)="alternarRecordatorio($event)" />
            @if (recordatorio.plan(); as p) {
              <ui-segmentos etiqueta="Día del recordatorio" [opciones]="dias" [valor]="'' + p.dia" (valorChange)="cambiarDia($event)" />
              <ui-segmentos etiqueta="Momento del día" [opciones]="horas" [valor]="momento()" (valorChange)="cambiarHora($event)" />
              <p class="ui-texto ui-suave">
                Te avisaremos cerca de las {{ horaTexto(p.hora) }}. El sistema puede adelantar o retrasar el aviso unos minutos.
              </p>
            }
            @if (sinPermiso()) {
              <ui-banner tono="alerta" titulo="Sin permiso para avisarte" accion="Abrir ajustes" (accionar)="abrirAjustes()">Sin las notificaciones activadas, AEDEX no puede mostrarte el recordatorio. Actívalas en los ajustes de notificaciones de la app.</ui-banner>
            }
          }
        </ui-tarjeta>

        <ui-tarjeta titulo="Constancia">
          <ui-interruptor titulo="Mostrar insignias" detalle="Solo las ves tú, en este teléfono" [marcado]="patio.insigniasVisibles()" (marcadoChange)="patio.verInsignias($event)" />
          @if (patio.insigniasVisibles()) {
            <div class="grupo">
              @for (i of patio.insignias(); track i.id) {
                <div class="insignia" [class.insignia--no]="!i.ganada">
                  <ion-icon [name]="i.ganada ? 'ribbon' : 'ribbon-outline'" aria-hidden="true" />
                  <span class="ui-texto">{{ i.texto }}<span class="ui-suave">{{ i.ganada ? '' : ' · aún no' }}</span></span>
                </div>
              }
            </div>
          }
        </ui-tarjeta>
      </div>
    </ion-content>
  `,
})
export class PatioPage {
  protected readonly patio = inject(Patio);
  protected readonly recordatorio = inject(Recordatorio);
  private readonly permisos = inject(Permisos);
  private readonly config = inject(ConfigMovilServicio);
  private readonly router = inject(Router);

  protected readonly dias = DIAS;
  protected readonly horas = HORAS;
  protected readonly horaTexto = textoHora;
  protected readonly error = signal('');
  protected readonly sinPermiso = signal(false);
  protected readonly activo = signal(false);
  protected readonly compartiendo = signal(false);
  protected readonly momento = computed(() => HORAS.find((h) => h.hora === this.recordatorio.plan()?.hora)?.valor ?? 'manana');

  constructor() {
    addIcons({ checkmarkCircleOutline, arrowBackOutline, ellipseOutline, phonePortraitOutline, ribbon, ribbonOutline, shareSocialOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    await Promise.all([this.patio.cargar(new Date(), this.config.config().elNino === 'FUERTE'), this.recordatorio.cargar()]);
    this.activo.set(!!this.recordatorio.plan());
  }

  protected async abrirAjustes(): Promise<void> {
    try {
      await this.permisos.abrirAjustesDeNotificaciones();
    } catch (e) {
      this.error.set(mensajeError(e));
    }
  }

  protected volver(): void {
    void this.router.navigateByUrl('/ciudadano/inicio');
  }

  protected async alternarRecordatorio(activo: boolean): Promise<void> {
    this.sinPermiso.set(false);
    this.activo.set(activo);
    if (!activo) return this.recordatorio.desactivar();
    await this.programar(PLAN_PREDETERMINADO);
  }

  protected cambiarDia(valor: string): Promise<void> {
    return this.programar({ ...(this.recordatorio.plan() ?? PLAN_PREDETERMINADO), dia: Number(valor) });
  }

  protected cambiarHora(valor: string): Promise<void> {
    const hora = HORAS.find((h) => h.valor === valor)?.hora ?? PLAN_PREDETERMINADO.hora;
    return this.programar({ ...(this.recordatorio.plan() ?? PLAN_PREDETERMINADO), hora, minuto: 0 });
  }

  private async programar(plan: PlanRecordatorio): Promise<void> {
    try {
      const r = await this.recordatorio.activar(plan);
      this.sinPermiso.set(r === 'sin-permiso');
      this.activo.set(r === 'activado');
    } catch (e) {
      this.activo.set(!!this.recordatorio.plan());
      this.error.set(`No se pudo programar el recordatorio. ${mensajeError(e)}`);
    }
  }

  protected async compartir(): Promise<void> {
    this.error.set('');
    this.compartiendo.set(true);
    try {
      const textos = textosTarjeta(this.patio.hechos(), this.patio.lista().length, new Date());
      await compartirTarjeta(await imagenTarjeta(textos), textos);
    } catch (e) {
      const m = mensajeError(e);
      if (!/cancel/i.test(m)) this.error.set(`No se pudo compartir. ${m}`);
    } finally {
      this.compartiendo.set(false);
    }
  }
}
