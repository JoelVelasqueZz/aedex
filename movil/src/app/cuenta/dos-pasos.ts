import { Component, OnInit, computed, inject, output, signal } from '@angular/core';
import { IonSpinner } from '@ionic/angular';
import { CodigosRecuperacion } from '../componentes/codigos-recuperacion';
import { QrClave } from '../componentes/qr-clave';
import { Alta, ApiSegundoFactor, Estado, mensajeSegundoFactor, sinEspacios } from '../core/segundo-factor';
import { Sesion } from '../core/sesion';
import { UiBoton, UiCampo } from '../ui';

type Vista = 'cargando' | 'estado' | 'alta' | 'codigos' | 'desactivar' | 'regenerar';

const fecha = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' });

/** La hoja de la verificación en dos pasos de la propia cuenta. */
@Component({
  selector: 'app-dos-pasos',
  imports: [CodigosRecuperacion, IonSpinner, QrClave, UiBoton, UiCampo],
  styles: `
    .vt-hoja__cuerpo { display: grid; gap: var(--espacio-4); padding-block: var(--espacio-2) var(--espacio-4); }
    .vt-hoja__pie { display: grid; gap: var(--espacio-2); justify-items: center; }
    .vt-hoja__pie > :first-child { width: 100%; }
    p { margin: 0; }
  `,
  template: `
    <form class="vt-hoja__caja" novalidate (submit)="$event.preventDefault(); enviar()">
      <h2>Verificación en dos pasos</h2>
      <div class="vt-hoja__cuerpo">
        @if (hecho()) { <p class="ui-texto" role="status">{{ hecho() }}</p> }
        @switch (vista()) {
          @case ('cargando') { <ion-spinner name="dots" aria-label="Consultando" /> }
          @case ('estado') {
            @if (estado(); as e) {
              <p class="ui-texto">{{ resumen() }}</p>
              @if (e.activo) {
                <button uiBoton variante="secundario" type="button" (click)="ir('regenerar')">Nuevos códigos</button>
                <button uiBoton variante="secundario" type="button" (click)="ir('desactivar')">Desactivar</button>
              } @else if (e.disponible) {
                <p class="ui-texto">Para activarla, confirma tu contraseña.</p>
                <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [(valor)]="password" />
              }
            }
          }
          @case ('alta') {
            @if (alta(); as a) { <app-qr-clave [secreto]="a.secreto" [uri]="a.uri" /> }
            <ui-campo etiqueta="Código de 6 dígitos" modo="numeric" autocompletar="one-time-code" [(valor)]="codigo" />
          }
          @case ('codigos') {
            <app-codigos-recuperacion [codigos]="codigos()" (continuar)="guardados()" />
          }
          @case ('desactivar') {
            <p class="ui-texto">Volverás a entrar solo con tu contraseña o con Google.</p>
            @if (estado()?.obligatorio) {
              <p class="ui-texto"><strong>Tu rol la exige: al desactivarla se cerrará tu sesión y tendrás que activarla otra vez al entrar.</strong></p>
            }
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [(valor)]="password" />
            @if (recuperacion()) {
              <ui-campo etiqueta="Código de recuperación" autocompletar="off" [(valor)]="recuperado" />
            } @else {
              <ui-campo etiqueta="Código de 6 dígitos" modo="numeric" autocompletar="one-time-code" [(valor)]="codigo" />
            }
            <button uiBoton variante="secundario" type="button" (click)="recuperacion.set(!recuperacion())">{{ recuperacion() ? 'Usar el código de la app' : 'Usar un código de recuperación' }}</button>
          }
          @case ('regenerar') {
            <p class="ui-texto">Los códigos de recuperación que tienes dejarán de servir.</p>
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [(valor)]="password" />
            <ui-campo etiqueta="Código de 6 dígitos" modo="numeric" autocompletar="one-time-code" [(valor)]="codigo" />
          }
        }
        @if (error()) { <p class="ui-campo__error" role="alert">{{ error() }}</p> }
      </div>
      @if (vista() !== 'codigos') {
        <div class="vt-hoja__pie">
          @if (accion(); as texto) {
            <button uiBoton principal type="submit" [disabled]="enviando()">
              @if (enviando()) { <ion-spinner name="dots" aria-label="Comprobando" /> } @else { {{ texto }} }
            </button>
          }
          <button uiBoton variante="texto" type="button" [disabled]="enviando()" (click)="cerrar.emit()">{{ vista() === 'estado' ? 'Cerrar' : 'Cancelar' }}</button>
        </div>
      }
    </form>
  `,
})
export class DosPasos implements OnInit {
  private readonly api = inject(ApiSegundoFactor);
  private readonly sesion = inject(Sesion);
  readonly cerrar = output<void>();
  /** El servidor cerró las sesiones de la cuenta: aquí ya se salió. */
  readonly sesionCerrada = output<void>();
  /** Mientras los códigos están a la vista, la hoja no debe cerrarse con un gesto. */
  readonly codigosALaVista = output<boolean>();

  protected readonly vista = signal<Vista>('cargando');
  protected readonly estado = signal<Estado | null>(null);
  protected readonly alta = signal<Alta | null>(null);
  protected readonly codigos = signal<string[]>([]);
  protected readonly password = signal('');
  protected readonly codigo = signal('');
  protected readonly recuperado = signal('');
  protected readonly recuperacion = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  protected readonly hecho = signal('');

  protected readonly resumen = computed(() => {
    const e = this.estado();
    if (!e) return '';
    if (e.activo) return `Activada desde el ${fecha.format(new Date(e.desde!))}. Códigos de recuperación sin usar: ${e.codigosRestantes}.`;
    if (!e.disponible) return 'No está disponible en este servidor.';
    const base = 'Además de la contraseña, pide un código de tu app autenticadora al entrar.';
    return e.obligatorio ? `${base} Tu rol la exige.` : base;
  });

  /** El texto del botón principal; vacío si en esta vista no hay nada que enviar. */
  protected readonly accion = computed(() => {
    const acciones: Partial<Record<Vista, string>> = { alta: 'Activar', desactivar: 'Sí, desactivar', regenerar: 'Generar códigos nuevos' };
    const e = this.estado();
    if (this.vista() === 'estado') return e && !e.activo && e.disponible ? 'Empezar' : '';
    return acciones[this.vista()] ?? '';
  });

  ngOnInit(): Promise<void> {
    return this.cargar();
  }

  protected ir(vista: Vista): void {
    this.error.set('');
    this.hecho.set('');
    this.limpiarCampos();
    this.recuperacion.set(false);
    this.vista.set(vista);
  }

  protected async enviar(): Promise<void> {
    if (this.enviando() || !this.accion()) return;
    const vista = this.vista();
    const password = this.password();
    const escrito = this.recuperacion() ? this.recuperado() : this.codigo();
    const falta =
      (vista !== 'alta' && !password && 'Escribe tu contraseña.') || (vista !== 'estado' && !sinEspacios(escrito) && 'Escribe el código.');
    if (falta) return this.error.set(falta);
    this.error.set('');
    this.hecho.set('');
    this.enviando.set(true);
    try {
      if (vista === 'estado') {
        this.alta.set(await this.api.alta(password));
        this.ir('alta');
      } else if (vista === 'alta') {
        this.verCodigos((await this.api.confirmar(sinEspacios(escrito))).codigosRecuperacion);
      } else if (vista === 'regenerar') {
        this.verCodigos((await this.api.regenerar(password, sinEspacios(escrito))).codigosRecuperacion);
      } else {
        await this.desactivar(password, escrito);
      }
    } catch (e) {
      this.error.set(mensajeSegundoFactor(e));
    } finally {
      this.enviando.set(false);
    }
  }

  protected async guardados(): Promise<void> {
    this.codigos.set([]);
    this.codigosALaVista.emit(false);
    await this.cargar();
  }

  private async desactivar(password: string, escrito: string): Promise<void> {
    const r = await this.api.desactivar(password, this.recuperacion() ? { recuperacion: escrito.trim() } : { codigo: sinEspacios(escrito) });
    if (r.sesionCerrada) {
      // Se sale ya, sin esperar a que una petición lo descubra. La cola no se toca
      this.sesion.expirada.set(true);
      await this.sesion.salir();
      this.sesionCerrada.emit();
      return;
    }
    this.hecho.set('Verificación desactivada.');
    await this.cargar();
  }

  private verCodigos(codigos: string[]): void {
    this.alta.set(null);
    this.limpiarCampos();
    this.codigos.set(codigos);
    this.vista.set('codigos');
    this.codigosALaVista.emit(true);
  }

  private limpiarCampos(): void {
    this.password.set('');
    this.codigo.set('');
    this.recuperado.set('');
  }

  private async cargar(): Promise<void> {
    this.limpiarCampos();
    this.error.set('');
    this.vista.set('cargando');
    try {
      this.estado.set(await this.api.estado());
    } catch (e) {
      this.estado.set(null);
      this.error.set(mensajeSegundoFactor(e));
    }
    this.vista.set('estado');
  }
}
