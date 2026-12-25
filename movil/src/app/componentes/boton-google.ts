import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { CARGAR_GOOGLE, GOOGLE_NATIVO, InicioGoogle } from '../core/google';
import { mensajeError } from '../core/mensajes';
import { Tema } from '../core/tema';
import { UiBoton } from '../ui';

/** El nonce del servidor dura 30 minutos: se pide otro antes de que venza. */
const RENOVAR_MS = 25 * 60_000;

/**
 * «Continuar con Google». En Android abre el selector del teléfono; en el navegador es el botón oficial de
 * Google. No se ve nada hasta que la pantalla llama a `preparar()` y el servidor dice que está activo.
 * Entrega el token tal cual: quien lo comprueba es el servidor.
 */
@Component({
  selector: 'app-boton-google',
  imports: [UiBoton],
  styles: `
    :host { display: grid; justify-items: center; gap: var(--espacio-4); }
    :host([hidden]) { display: none; }
    p { margin: 0; font-size: var(--letra-detalle); color: var(--suave); }
    button { width: 100%; }
    img { width: 20px; height: 20px; margin-inline-end: var(--espacio-2); }
    /* Sin esto, el marco de Google se ve con fondo blanco en el tema oscuro */
    div { width: 100%; display: grid; justify-items: center; color-scheme: light; }
    div:empty { display: none; }
  `,
  template: `
    @if (listo()) {
      @if (separador()) { <p>o</p> }
      @if (nativo.disponible) {
        <button uiBoton variante="secundario" type="button" [disabled]="abriendo()" (click)="abrir()"><img src="assets/google.svg" alt="" />Continuar con Google</button>
      }
    }
    <div #sitio></div>
  `,
})
export class BotonGoogle {
  private readonly http = inject(HttpClient);
  private readonly cargar = inject(CARGAR_GOOGLE);
  protected readonly nativo = inject(GOOGLE_NATIVO);
  private readonly tema = inject(Tema);
  private readonly sitio = viewChild.required<ElementRef<HTMLElement>>('sitio');
  private readonly inicio = signal<InicioGoogle | null>(null);
  private temporizador?: ReturnType<typeof setTimeout>;
  private destruido = false;

  readonly separador = input(true);
  /** El token que dio Google. */
  readonly elegida = output<string>();
  /** Por qué no se pudo, para mostrarlo. Cancelar no es un fallo. */
  readonly fallo = output<string>();
  protected readonly listo = signal(false);
  protected readonly abriendo = signal(false);

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      clearTimeout(this.temporizador);
    });
    effect(() => {
      const i = this.inicio();
      const { oscuro } = this.tema.actual();
      if (i && !this.nativo.disponible) void this.dibujar(i, oscuro);
    });
  }

  /** Pregunta al servidor si Google está activo y pide un nonce. Sin señal, el botón no aparece. */
  async preparar(): Promise<void> {
    await this.pedirInicio().catch(() => undefined);
  }

  private async pedirInicio(): Promise<InicioGoogle | null> {
    clearTimeout(this.temporizador);
    const i = await firstValueFrom(this.http.post<InicioGoogle>(`${urlApi()}/api/auth/google/inicio`, {}).pipe(timeout(10_000)));
    if (this.destruido) return null;
    if (!i.activo || !i.clientId || !i.nonce) {
      this.listo.set(false);
      return null;
    }
    this.inicio.set(i);
    if (this.nativo.disponible) this.listo.set(true);
    else this.temporizador = setTimeout(() => void this.preparar(), RENOVAR_MS);
    return i;
  }

  /** En Android se pide un nonce nuevo en cada toque: el teléfono pudo pasar horas dormido. */
  protected async abrir(): Promise<void> {
    if (this.abriendo()) return;
    this.abriendo.set(true);
    try {
      const i = await this.pedirInicio();
      const token = i && (await this.nativo.elegir(i.clientId!, i.nonce!));
      if (token) this.elegida.emit(token);
    } catch (e) {
      this.fallo.emit(mensajeError(e));
    } finally {
      this.abriendo.set(false);
    }
  }

  private async dibujar({ clientId, nonce }: InicioGoogle, oscuro: boolean): Promise<void> {
    const google = await this.cargar().catch(() => null);
    if (!google || this.destruido) return;
    const sitio = this.sitio().nativeElement;
    google.initialize({
      client_id: clientId!,
      nonce: nonce!,
      ux_mode: 'popup',
      auto_select: false,
      callback: ({ credential }) => {
        if (credential && !this.destruido) this.elegida.emit(credential);
      },
    });
    sitio.replaceChildren();
    google.renderButton(sitio, {
      type: 'standard',
      theme: oscuro ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      locale: 'es-419',
      width: Math.min(400, Math.max(200, (sitio.parentElement?.clientWidth ?? 0) || 320)),
    });
    this.listo.set(true);
  }
}
