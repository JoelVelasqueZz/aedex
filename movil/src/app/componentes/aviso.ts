import { Component, OnDestroy, booleanAttribute, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { IonIcon } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { alertCircleOutline, checkmarkOutline, closeOutline, cloudOfflineOutline, informationCircleOutline, syncOutline, timeOutline, wifiOutline } from 'ionicons/icons';
import { puntuar } from '../core/mensajes';
import { Deslizar } from './deslizar';
import { TipoAviso, TurnoAvisos } from './turno-avisos';

const ICONOS: Record<TipoAviso, string> = { error: 'alert-circle-outline', neutro: 'information-circle-outline', ok: 'checkmark-outline' };
/** Una confirmación se va sola; un problema, nunca. */
export const DURACION_OK = 5000;
/** Lo que tarda en cerrarse el hueco (--normal). */
const CIERRE = 220;

/**
 * Aviso flotante de la app, el único: confirmación (`ok`), información (`neutro`) o problema que pide
 * una acción (`error`). Va entre la cabecera y el contenido, y le hace sitio: no tapa nada.
 * Se quita con la X o deslizándolo; quitarlo no resuelve el problema, que sigue en su lugar.
 */
@Component({
  selector: 'app-aviso',
  imports: [Deslizar, IonIcon],
  template: `
    @if (visible()) {
      <div class="vt-aviso__hueco" [class.cierra]="cerrando()">
        <div class="vt-aviso__recorte">
          <div
            class="vt-aviso vt-aviso--{{ tipo() }}"
            vtDeslizar
            [attr.role]="tipo() === 'error' ? 'alert' : 'status'"
            (agarrar)="parar()"
            (soltado)="contar()"
            (descartar)="quitar()"
          >
            <ion-icon [name]="icono() || iconos[tipo()]" aria-hidden="true" />
            <span class="texto">{{ puntuar(texto()) }}</span>
            @if (accion()) {
              <button type="button" class="accion" (click)="actua()">{{ accion() }}</button>
            }
            <button type="button" class="cerrar" aria-label="Cerrar aviso" (click)="quitar()">
              <ion-icon name="close-outline" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    }
  `,
})
export class Aviso implements OnDestroy {
  private readonly turno = inject(TurnoAvisos);

  readonly tipo = input<TipoAviso>('error');
  readonly texto = input.required<string>();
  readonly icono = input('');
  readonly accion = input('');
  /** De toda la app (conexión y envíos), no de la pantalla que se ve. */
  readonly global = input(false, { transform: booleanAttribute });
  /** Con clave, una vez quitado no vuelve por lo mismo aunque la pantalla se cargue de nuevo. */
  readonly clave = input('');
  readonly actuar = output<void>();
  readonly cerrar = output<void>();

  protected readonly iconos = ICONOS;
  protected readonly puntuar = puntuar;
  protected readonly cerrando = signal(false);
  private readonly firma = computed(() => `${this.tipo()}|${this.texto()}`);
  private readonly quitado = signal('');
  private readonly vigente = computed(
    () => this.quitado() !== this.firma() && !(this.clave() && this.turno.estaQuitado(this.clave(), this.firma())),
  );
  protected readonly visible = computed(() => this.vigente() && this.turno.actual() === this);
  private reloj?: ReturnType<typeof setTimeout>;

  constructor() {
    addIcons({ alertCircleOutline, checkmarkOutline, closeOutline, cloudOfflineOutline, informationCircleOutline, syncOutline, timeOutline, wifiOutline });
    effect(() => {
      const [vigente, tipo, global] = [this.vigente(), this.tipo(), this.global()];
      untracked(() => (vigente ? this.turno.anotar(this, tipo, global) : this.turno.retirar(this)));
    });
    effect(() => {
      this.firma();
      if (this.visible()) untracked(() => this.contar());
      else this.parar();
    });
  }

  ngOnDestroy(): void {
    this.parar();
    this.turno.retirar(this);
  }

  protected actua(): void {
    if (this.clave()) this.turno.olvidar(this.clave());
    this.actuar.emit();
  }

  protected contar(): void {
    this.parar();
    if (this.tipo() === 'ok') this.reloj = setTimeout(() => this.quitar(), DURACION_OK);
  }

  protected parar(): void {
    clearTimeout(this.reloj);
  }

  /** Primero se cierra el hueco y después se avisa a la pantalla. */
  protected quitar(): void {
    if (this.cerrando()) return;
    this.parar();
    this.cerrando.set(true);
    const firma = this.firma();
    setTimeout(() => {
      this.cerrando.set(false);
      this.quitado.set(firma);
      if (this.clave()) this.turno.recordarQuitado(this.clave(), firma);
      this.cerrar.emit();
    }, CIERRE);
  }
}
