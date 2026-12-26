import { HttpErrorResponse } from '@angular/common/http';
import { Component, OnInit, inject, input, output, signal } from '@angular/core';
import { CodigosRecuperacion } from '../componentes/codigos-recuperacion';
import { QrClave } from '../componentes/qr-clave';
import { Alta, ApiSegundoFactor, Reto, mensajeSegundoFactor, sinEspacios } from '../core/segundo-factor';
import { Sesion } from '../core/sesion';
import { UiBoton, UiCampo } from '../ui';

/**
 * El segundo paso del ingreso: escribir el código o, si el rol lo exige y aún no lo tiene, activarlo.
 * Hasta terminar no hay sesión.
 */
@Component({
  selector: 'app-paso-ingreso',
  imports: [CodigosRecuperacion, QrClave, UiBoton, UiCampo],
  styles: `
    :host, form { display: grid; gap: var(--espacio-4); }
    h2 { margin: 0; font-size: var(--letra-seccion); color: var(--titulo); }
    p { margin: 0; }
  `,
  template: `
    @if (codigos(); as lista) {
      <h2>Guarda tus códigos de recuperación</h2>
      <app-codigos-recuperacion [codigos]="lista" (continuar)="terminar()" />
    } @else {
      <form novalidate (submit)="$event.preventDefault(); enviar()">
        @if (reto().tipo === 'ALTA_SEGUNDO_FACTOR') {
          <h2>Activa la verificación en dos pasos</h2>
          <p class="ui-texto">Tu rol la exige. Se configura una sola vez.</p>
          @if (datos(); as d) { <app-qr-clave [secreto]="d.secreto" [uri]="d.uri" /> }
        } @else {
          <h2>Verificación en dos pasos</h2>
          <p class="ui-texto">{{ recuperacion() ? 'Escribe uno de los códigos que guardaste al activarla.' : 'Escribe el código que muestra tu app autenticadora.' }}</p>
        }
        @if (recuperacion()) {
          <ui-campo etiqueta="Código de recuperación" autocompletar="off" [(valor)]="recuperado" />
        } @else {
          <ui-campo etiqueta="Código de 6 dígitos" modo="numeric" autocompletar="one-time-code" [(valor)]="codigo" />
        }
        @if (error()) { <p class="ui-campo__error" role="alert">{{ error() }}</p> }
        <button uiBoton principal type="submit" [disabled]="enviando()">
          {{ enviando() ? 'Comprobando…' : reto().tipo === 'ALTA_SEGUNDO_FACTOR' ? 'Activar' : 'Verificar' }}
        </button>
        @if (reto().tipo === 'SEGUNDO_FACTOR') {
          <button uiBoton variante="secundario" type="button" [disabled]="enviando()" (click)="alternar()">{{ recuperacion() ? 'Usar el código de la app' : 'Usar un código de recuperación' }}</button>
        }
        <button uiBoton variante="texto" type="button" [disabled]="enviando()" (click)="salir.emit('')">Cancelar</button>
      </form>
    }
  `,
})
export class PasoIngreso implements OnInit {
  readonly reto = input.required<Reto>();
  /** Ya hay sesión. */
  readonly entrado = output<void>();
  /** Volver al primer paso, con el motivo si lo hay. */
  readonly salir = output<string>();

  private readonly api = inject(ApiSegundoFactor);
  private readonly sesion = inject(Sesion);
  protected readonly datos = signal<Alta | null>(null);
  protected readonly codigos = signal<string[] | null>(null);
  protected readonly recuperacion = signal(false);
  protected readonly codigo = signal('');
  protected readonly recuperado = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  /** La sesión ya concedida, a la espera de que la persona guarde sus códigos. */
  private token = '';

  async ngOnInit(): Promise<void> {
    if (this.reto().tipo !== 'ALTA_SEGUNDO_FACTOR') return;
    try {
      this.datos.set(await this.api.altaConTicket(this.reto().pendiente));
    } catch (e) {
      this.fallo(e);
    }
  }

  protected alternar(): void {
    this.recuperacion.update((r) => !r);
    this.error.set('');
  }

  protected async enviar(): Promise<void> {
    if (this.enviando()) return;
    const escrito = this.recuperacion() ? this.recuperado() : this.codigo();
    if (!sinEspacios(escrito)) return this.error.set('Escribe el código.');
    this.error.set('');
    this.enviando.set(true);
    const { tipo, pendiente } = this.reto();
    try {
      if (tipo === 'ALTA_SEGUNDO_FACTOR') {
        const r = await this.api.confirmarConTicket(pendiente, sinEspacios(escrito));
        this.token = r.accessToken;
        this.datos.set(null);
        this.codigos.set(r.codigosRecuperacion);
      } else {
        await this.sesion.verificar(pendiente, this.recuperacion() ? { recuperacion: escrito.trim() } : { codigo: sinEspacios(escrito) });
        this.entrado.emit();
      }
    } catch (e) {
      this.fallo(e);
    } finally {
      this.enviando.set(false);
    }
  }

  protected async terminar(): Promise<void> {
    await this.sesion.iniciar(this.token);
    this.entrado.emit();
  }

  private fallo(e: unknown): void {
    const mensaje = mensajeSegundoFactor(e);
    // Sin ticket no queda más que identificarse otra vez
    if (e instanceof HttpErrorResponse && e.error?.codigo === 'PENDIENTE_VENCIDO') this.salir.emit(mensaje);
    else this.error.set(mensaje);
  }
}
