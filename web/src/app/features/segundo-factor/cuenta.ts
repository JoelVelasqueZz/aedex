import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { Sesion } from '../../core/sesion';
import { BotonGoogle } from '../../ui/boton-google';
import { Alta, Confirmacion, Estado, SegundoFactorApi, googleRechazado, mensajeSegundoFactor, sinEspacios } from './api';
import { CodigosRecuperacion } from './codigos';
import { QrClave } from './qr-clave';

type Vista = 'cerrado' | 'cargando' | 'estado' | 'alta' | 'codigos' | 'desactivar' | 'regenerar';

const fecha = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Guayaquil' });

/** La verificación en dos pasos de la propia cuenta. No pide nada al servidor hasta que se abre. */
@Component({
  selector: 'app-cuenta-segundo-factor',
  imports: [BotonGoogle, CodigosRecuperacion, NgTemplateOutlet, QrClave],
  template: `
    <!-- Quién eres: la contraseña o, si la cuenta no tiene, la misma cuenta de Google -->
    <ng-template #quien>
      @if (!conGoogle()) {
        <label for="dos-password">Contraseña</label>
        <input #clave id="dos-password" type="password" autocomplete="current-password" maxlength="72" />
      } @else if (googleToken()) {
        <p role="status">Cuenta de Google elegida.</p>
      } @else {
        <app-boton-google [separador]="false" (elegida)="elegida($event)" />
      }
    </ng-template>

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
            <p>Para activarla, confirma {{ conGoogle() ? 'con tu cuenta de Google' : 'tu contraseña' }}.</p>
            <ng-container [ngTemplateOutlet]="quien" />
            @if (!conGoogle() || googleToken()) {
              <button type="submit" class="principal" [disabled]="enviando()">Empezar</button>
            }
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
          <p>Volverás a entrar solo con {{ conGoogle() ? 'Google' : 'tu contraseña o con Google' }}.</p>
          @if (estado()?.obligatorio) {
            <p class="aviso medio">Tu rol la exige: al desactivarla se cerrará tu sesión y tendrás que activarla otra vez al entrar.</p>
          }
          @if (!conGoogle()) { <ng-container [ngTemplateOutlet]="quien" /> }
          @if (recuperacion()) {
            <label for="dos-recuperacion">Código de recuperación</label>
            <input #codigo id="dos-recuperacion" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="40" />
          } @else {
            <label for="dos-codigo">Código de 6 dígitos</label>
            <input #codigo id="dos-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
          }
          @if (conGoogle()) { <ng-container [ngTemplateOutlet]="quien" /> }
          <button type="submit" class="principal" [disabled]="enviando()">Sí, desactivar</button>
          <button type="button" (click)="recuperacion.set(!recuperacion())">{{ recuperacion() ? 'Usar el código de la app' : 'Usar un código de recuperación' }}</button>
        </form>
      }
      @case ('regenerar') {
        <form class="cuerpo" (submit)="regenerar($event)" novalidate>
          <p>Los códigos de recuperación que tienes dejarán de servir.</p>
          @if (!conGoogle()) { <ng-container [ngTemplateOutlet]="quien" /> }
          <label for="dos-codigo">Código de 6 dígitos</label>
          <input #codigo id="dos-codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="20" />
          @if (conGoogle()) { <ng-container [ngTemplateOutlet]="quien" /> }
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
  /** La cuenta no tiene contraseña de AEDEX: confirma con Google. */
  protected readonly conGoogle = signal(false);
  protected readonly googleToken = signal('');
  protected readonly enviando = signal(false);
  protected readonly error = signal('');
  protected readonly hecho = signal('');

  protected readonly resumen = computed(() => {
    // Recién activada o con códigos nuevos: el estado anterior ya no vale
    if (this.vista() === 'codigos') return 'Activada. Guarda tus códigos de recuperación.';
    const e = this.estado();
    if (!e) return 'Pide un código de tu app autenticadora al entrar.';
    if (e.activo) return `Activada desde el ${fecha.format(new Date(e.desde!))}. Códigos de recuperación sin usar: ${e.codigosRestantes}.`;
    if (!e.disponible) return 'No está disponible en este servidor.';
    return e.obligatorio ? 'Desactivada. Tu rol la exige.' : 'Desactivada. Pide un código de tu app autenticadora al entrar.';
  });

  protected async abrir(): Promise<void> {
    this.hecho.set('');
    // Si no se puede saber, se pide la contraseña, como siempre
    void this.api.sinPassword().then((sin) => this.conGoogle.set(sin), () => undefined);
    await this.cargar();
  }

  /** Google ya dijo quién es: sigue lo que se estaba haciendo. */
  protected elegida(token: string): Promise<void> {
    this.googleToken.set(token);
    const vista = this.vista();
    return vista === 'regenerar' ? this.regenerar() : vista === 'desactivar' ? this.desactivar() : this.empezar();
  }

  protected cerrar(): void {
    this.googleToken.set('');
    this.alta.set(null);
    this.error.set('');
    this.hecho.set('');
    this.vista.set('cerrado');
  }

  protected ir(vista: Vista): void {
    this.error.set('');
    this.hecho.set('');
    this.recuperacion.set(false);
    this.googleToken.set('');
    this.vista.set(vista);
  }

  /** Lo que confirma quién es, o null después de decir qué falta. */
  private quienEs(conCodigo: string | null): Confirmacion | null {
    const google = this.conGoogle();
    const clave = google ? this.googleToken() : this.clave()!.nativeElement.value;
    if (clave && conCodigo !== '') return google ? { googleToken: clave } : { password: clave };
    this.error.set(
      google ? (clave ? 'Escribe el código.' : 'Elige tu cuenta de Google.') : conCodigo === null ? 'Escribe tu contraseña.' : 'Escribe tu contraseña y el código.',
    );
    return null;
  }

  protected async empezar(evento?: Event): Promise<void> {
    evento?.preventDefault();
    const quien = this.quienEs(null);
    if (!quien) return;
    await this.intentar(async () => {
      this.alta.set(await this.api.alta(quien));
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

  protected async regenerar(evento?: Event): Promise<void> {
    evento?.preventDefault();
    const codigo = sinEspacios(this.campo()!.nativeElement.value);
    const quien = this.quienEs(codigo);
    if (!quien) return;
    await this.intentar(async () => {
      this.verCodigos((await this.api.regenerar(quien, codigo)).codigosRecuperacion);
    });
  }

  protected async desactivar(evento?: Event): Promise<void> {
    evento?.preventDefault();
    const escrito = this.campo()!.nativeElement.value;
    const quien = this.quienEs(sinEspacios(escrito));
    if (!quien) return;
    const prueba = this.recuperacion() ? { recuperacion: escrito.trim() } : { codigo: sinEspacios(escrito) };
    await this.intentar(async () => {
      const r = await this.api.desactivar(quien, prueba);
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
    this.googleToken.set('');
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
      if (googleRechazado(e)) this.googleToken.set('');
      this.error.set(mensajeSegundoFactor(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
