import { HttpErrorResponse } from '@angular/common/http';
import { Component, ElementRef, OnInit, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { Sesion } from '../../core/sesion';
import { Alta, Reto, SegundoFactorApi, mensajeSegundoFactor, sinEspacios } from './api';
import { CodigosRecuperacion } from './codigos';
import { QrClave } from './qr-clave';

/**
 * El segundo paso del ingreso: escribir el código o, si el rol lo exige y aún no lo tiene, activarlo.
 * Hasta terminar no hay sesión.
 */
@Component({
  selector: 'app-paso-ingreso',
  imports: [CodigosRecuperacion, QrClave],
  template: `
    @if (codigos(); as lista) {
      <h2>Guarda tus códigos de recuperación</h2>
      <app-codigos-recuperacion [codigos]="lista" (continuar)="terminar()" />
    } @else {
      <form (submit)="enviar($event)" novalidate aria-labelledby="titulo-paso">
        @if (reto().tipo === 'ALTA_SEGUNDO_FACTOR') {
          <h2 id="titulo-paso">Activa la verificación en dos pasos</h2>
          <p class="suave">Tu rol la exige. Se configura una sola vez.</p>
          @if (datos(); as d) {
            <app-qr-clave [secreto]="d.secreto" [uri]="d.uri" />
          }
        } @else {
          <h2 id="titulo-paso">Verificación en dos pasos</h2>
          <p class="suave">{{ recuperacion() ? 'Escribe uno de los códigos que guardaste al activarla.' : 'Escribe el código que muestra tu app autenticadora.' }}</p>
        }
        @if (recuperacion()) {
          <label for="recuperacion">Código de recuperación</label>
          <input #campo id="recuperacion" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" />
        } @else {
          <label for="codigo">Código de 6 dígitos</label>
          <input #campo id="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
        }
        @if (error()) {
          <p class="aviso error" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="principal" [disabled]="enviando()">
          {{ enviando() ? 'Comprobando…' : reto().tipo === 'ALTA_SEGUNDO_FACTOR' ? 'Activar' : 'Verificar' }}
        </button>
        @if (reto().tipo === 'SEGUNDO_FACTOR') {
          <button type="button" [disabled]="enviando()" (click)="alternar()">{{ recuperacion() ? 'Usar el código de la app' : 'Usar un código de recuperación' }}</button>
        }
        <button type="button" [disabled]="enviando()" (click)="salir.emit('')">Cancelar</button>
      </form>
    }
  `,
  styles: `
    form { display: flex; flex-direction: column; gap: var(--espacio-3); }
    h2, p { margin: 0; }
    label { margin: var(--espacio-2) 0 0; }
    input { margin: calc(-1 * var(--espacio-1)) 0 0; letter-spacing: 0.12em; }
    :host > h2 { margin: 0 0 var(--espacio-3); }
  `,
})
export class PasoIngreso implements OnInit {
  readonly reto = input.required<Reto>();
  /** Ya hay sesión; `false` si el rol no puede usar el panel. */
  readonly entrado = output<boolean>();
  /** Volver al primer paso, con el motivo si lo hay. */
  readonly salir = output<string>();

  private readonly api = inject(SegundoFactorApi);
  private readonly sesion = inject(Sesion);
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('campo');
  protected readonly datos = signal<Alta | null>(null);
  protected readonly codigos = signal<string[] | null>(null);
  protected readonly recuperacion = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  /** La sesión ya concedida, a la espera de que la persona guarde sus códigos. */
  private token = '';

  constructor() {
    // Con el QR delante no se salta al campo: en pantallas pequeñas lo dejaría fuera de la vista
    effect(() => {
      const campo = this.campo();
      if (campo && this.reto().tipo === 'SEGUNDO_FACTOR') campo.nativeElement.focus();
    });
  }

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

  protected async enviar(evento: Event): Promise<void> {
    evento.preventDefault();
    const escrito = this.campo()!.nativeElement.value;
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
        const prueba = this.recuperacion() ? { recuperacion: escrito.trim() } : { codigo: sinEspacios(escrito) };
        this.entrado.emit(await this.sesion.verificar(pendiente, prueba));
      }
    } catch (e) {
      this.fallo(e);
    } finally {
      this.enviando.set(false);
    }
  }

  protected terminar(): void {
    this.sesion.usar(this.token);
    this.entrado.emit(true);
  }

  private fallo(e: unknown): void {
    const mensaje = mensajeSegundoFactor(e);
    // Sin ticket no queda más que identificarse otra vez
    if ((e as HttpErrorResponse).error?.codigo === 'PENDIENTE_VENCIDO') this.salir.emit(mensaje);
    else this.error.set(mensaje);
  }
}
