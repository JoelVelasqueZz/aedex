import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Sesion } from '../../core/sesion';
import { Alta, Estado, SegundoFactorApi, mensajeSegundoFactor, sinEspacios } from './api';
import { CodigosRecuperacion } from './codigos';
import { QrClave } from './qr-clave';

type Vista = 'cerrado' | 'cargando' | 'estado' | 'alta' | 'codigos' | 'desactivar' | 'regenerar';

const fecha = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' });

/** La verificación en dos pasos de la propia cuenta. No pide nada al servidor hasta que se abre. */
@Component({
  selector: 'app-cuenta-segundo-factor',
  imports: [CodigosRecuperacion, QrClave],
  template: `
    <div class="cabecera">
      <div class="que">
        <span class="nombre">Verificación en dos pasos</span>
        <p class="ayuda">{{ resumen() }}</p>
      </div>
      @if (vista() === 'cerrado') {
        <button type="button" (click)="abrir()">Configurar</button>
      } @else if (vista() !== 'codigos') {
        <button type="button" [disabled]="enviando()" (click)="cerrar()">Cerrar</button>
      }
    </div>

    @if (hecho()) {
      <p class="aviso ok" role="status">{{ hecho() }}</p>
    }
    @if (error()) {
      <p class="aviso error" role="alert">{{ error() }}</p>
    }

    @switch (vista()) {
      @case ('cargando') {
        <p class="suave cuerpo" role="status">Consultando…</p>
      }
      @case ('estado') {
        @if (estado()?.activo) {
          <div class="cuerpo botones">
            <button type="button" (click)="ir('regenerar')">Nuevos códigos</button>
            <button type="button" (click)="ir('desactivar')">Desactivar</button>
          </div>
        } @else if (estado()?.disponible) {
          <form class="cuerpo" (submit)="empezar($event)" novalidate>
            <p>Para activarla, confirma tu contraseña.</p>
            <label for="dos-password">Contraseña</label>
            <input #clave id="dos-password" type="password" autocomplete="current-password" maxlength="72" />
            <button type="submit" class="principal" [disabled]="enviando()">Empezar</button>
          </form>
        }
      }
      @case ('alta') {
        <form class="cuerpo" (submit)="confirmar($event)" novalidate>
          @if (alta(); as a) {
            <app-qr-clave [secreto]="a.secreto" [uri]="a.uri" />
          }
          <label for="dos-codigo">Código de 6 dígitos</label>
          <input #codigo id="dos-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
          <button type="submit" class="principal" [disabled]="enviando()">Activar</button>
        </form>
      }
      @case ('codigos') {
        <div class="cuerpo">
          <app-codigos-recuperacion [codigos]="codigos()" (continuar)="guardados()" />
        </div>
      }
      @case ('desactivar') {
        <form class="cuerpo" (submit)="desactivar($event)" novalidate>
          <p>Volverás a entrar solo con tu contraseña o con Google.</p>
          @if (estado()?.obligatorio) {
            <p class="aviso medio">Tu rol la exige: al desactivarla se cerrará tu sesión y tendrás que activarla otra vez al entrar.</p>
          }
          <label for="dos-password">Contraseña</label>
          <input #clave id="dos-password" type="password" autocomplete="current-password" maxlength="72" />
          @if (recuperacion()) {
            <label for="dos-recuperacion">Código de recuperación</label>
            <input #codigo id="dos-recuperacion" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" />
          } @else {
            <label for="dos-codigo">Código de 6 dígitos</label>
            <input #codigo id="dos-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
          }
          <button type="submit" class="principal" [disabled]="enviando()">Sí, desactivar</button>
          <button type="button" (click)="recuperacion.set(!recuperacion())">{{ recuperacion() ? 'Usar el código de la app' : 'Usar un código de recuperación' }}</button>
        </form>
      }
      @case ('regenerar') {
        <form class="cuerpo" (submit)="regenerar($event)" novalidate>
          <p>Los códigos de recuperación que tienes dejarán de servir.</p>
          <label for="dos-password">Contraseña</label>
          <input #clave id="dos-password" type="password" autocomplete="current-password" maxlength="72" />
          <label for="dos-codigo">Código de 6 dígitos</label>
          <input #codigo id="dos-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
          <button type="submit" class="principal" [disabled]="enviando()">Generar códigos nuevos</button>
        </form>
      }
    }
  `,
  styles: `
    :host { display: block; }
    p { margin: 0; }
    .cabecera { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--espacio-3) var(--espacio-5); min-height: 68px; padding: var(--espacio-3) 0; }
    .que { flex: 1 1 200px; min-width: 0; }
    .nombre { color: var(--titulo); font-weight: 600; }
    .ayuda { display: block; max-width: 52ch; margin-top: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); }
    .cuerpo { display: flex; flex-direction: column; gap: var(--espacio-3); max-width: 360px; padding: 0 0 var(--espacio-4); }
    .botones { flex-direction: row; flex-wrap: wrap; }
    .aviso { margin: 0 0 var(--espacio-4); }
    .cuerpo .aviso { margin: 0; }
    label { margin: var(--espacio-1) 0 0; }
    input { margin: calc(-1 * var(--espacio-1)) 0 0; }
  `,
})
export class CuentaSegundoFactor {
  private readonly api = inject(SegundoFactorApi);
  private readonly sesion = inject(Sesion);
  private readonly clave = viewChild<ElementRef<HTMLInputElement>>('clave');
  private readonly campo = viewChild<ElementRef<HTMLInputElement>>('codigo');

  protected readonly vista = signal<Vista>('cerrado');
  protected readonly estado = signal<Estado | null>(null);
  protected readonly alta = signal<Alta | null>(null);
  protected readonly codigos = signal<string[]>([]);
  protected readonly recuperacion = signal(false);
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  protected readonly hecho = signal('');

  protected readonly resumen = computed(() => {
    // Recién activada o con códigos nuevos: el estado anterior ya no vale
    if (this.vista() === 'codigos') return 'Activada. Guarda tus códigos de recuperación.';
    const e = this.estado();
    if (!e) return 'Además de la contraseña, pide un código de tu app autenticadora al entrar.';
    if (e.activo) return `Activada desde el ${fecha.format(new Date(e.desde!))}. Códigos de recuperación sin usar: ${e.codigosRestantes}.`;
    if (!e.disponible) return 'No está disponible en este servidor.';
    return e.obligatorio ? 'Desactivada. Tu rol la exige.' : 'Desactivada. Pide un código de tu app autenticadora al entrar.';
  });

  protected async abrir(): Promise<void> {
    this.hecho.set('');
    await this.cargar();
  }

  protected cerrar(): void {
    this.alta.set(null);
    this.error.set('');
    this.hecho.set('');
    this.vista.set('cerrado');
  }

  protected ir(vista: Vista): void {
    this.error.set('');
    this.hecho.set('');
    this.recuperacion.set(false);
    this.vista.set(vista);
  }

  protected async empezar(evento: Event): Promise<void> {
    evento.preventDefault();
    const password = this.clave()!.nativeElement.value;
    if (!password) return this.error.set('Escribe tu contraseña.');
    await this.intentar(async () => {
      this.alta.set(await this.api.alta(password));
      this.vista.set('alta');
    });
  }

  protected async confirmar(evento: Event): Promise<void> {
    evento.preventDefault();
    const codigo = sinEspacios(this.campo()!.nativeElement.value);
    if (!codigo) return this.error.set('Escribe el código.');
    await this.intentar(async () => {
      this.verCodigos((await this.api.confirmar(codigo)).codigosRecuperacion);
    });
  }

  protected async regenerar(evento: Event): Promise<void> {
    evento.preventDefault();
    const password = this.clave()!.nativeElement.value;
    const codigo = sinEspacios(this.campo()!.nativeElement.value);
    if (!password || !codigo) return this.error.set('Escribe tu contraseña y el código.');
    await this.intentar(async () => {
      this.verCodigos((await this.api.regenerar(password, codigo)).codigosRecuperacion);
    });
  }

  protected async desactivar(evento: Event): Promise<void> {
    evento.preventDefault();
    const password = this.clave()!.nativeElement.value;
    const escrito = this.campo()!.nativeElement.value;
    if (!password || !sinEspacios(escrito)) return this.error.set('Escribe tu contraseña y el código.');
    const prueba = this.recuperacion() ? { recuperacion: escrito.trim() } : { codigo: sinEspacios(escrito) };
    await this.intentar(async () => {
      const r = await this.api.desactivar(password, prueba);
      // El servidor cerró las sesiones: se sale ya, sin esperar a que una petición lo descubra
      if (r.sesionCerrada) return this.sesion.expirar('Desactivaste la verificación en dos pasos. Entra para activarla de nuevo.');
      this.hecho.set('Verificación desactivada.');
      await this.cargar();
    });
  }

  protected async guardados(): Promise<void> {
    this.codigos.set([]);
    await this.cargar();
  }

  private verCodigos(codigos: string[]): void {
    this.alta.set(null);
    this.codigos.set(codigos);
    this.vista.set('codigos');
  }

  private async cargar(): Promise<void> {
    this.error.set('');
    this.vista.set('cargando');
    try {
      this.estado.set(await this.api.estado());
      this.vista.set('estado');
    } catch (e) {
      this.vista.set('cerrado');
      this.error.set(mensajeSegundoFactor(e));
    }
  }

  private async intentar(accion: () => Promise<void>): Promise<void> {
    this.error.set('');
    this.enviando.set(true);
    try {
      await accion();
    } catch (e) {
      this.error.set(mensajeSegundoFactor(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
