import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, effect, inject, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../core/config';
import { CARGAR_GOOGLE, InicioGoogle } from '../core/google';
import { Tema } from '../core/tema';

/** El nonce del servidor dura 30 minutos: se pide otro antes de que venza. */
const RENOVAR_MS = 25 * 60_000;

/**
 * El botón oficial de Google. Pregunta al servidor si está activo; si no lo está, o si Google no
 * carga, no se ve nada. Entrega el token tal cual: quien lo comprueba es el servidor.
 */
@Component({
  selector: 'app-boton-google',
  template: `
    @if (listo()) {
      <p class="suave">o</p>
    }
    <div #sitio></div>
  `,
  styles: `
    :host { display: block; }
    :host([hidden]) { display: none; }
    p { margin: var(--espacio-3) 0; text-align: center; }
    /* Sin esto, el marco de Google se ve con fondo blanco en el tema oscuro */
    div { color-scheme: light; }
  `,
})
export class BotonGoogle {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  private readonly cargar = inject(CARGAR_GOOGLE);
  private readonly tema = inject(Tema);
  private readonly sitio = viewChild.required<ElementRef<HTMLElement>>('sitio');
  private readonly inicio = signal<InicioGoogle | null>(null);
  private temporizador?: ReturnType<typeof setTimeout>;
  private destruido = false;

  protected readonly listo = signal(false);
  /** El token que dio Google. */
  readonly elegida = output<string>();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      clearTimeout(this.temporizador);
    });
    effect(() => {
      const i = this.inicio();
      const oscuro = this.tema.oscuro();
      if (i?.activo) void this.dibujar(i, oscuro);
    });
    void this.renovar();
  }

  /** Pide otro nonce y vuelve a dibujar el botón: hace falta si el servidor rechazó el token. */
  async renovar(): Promise<void> {
    clearTimeout(this.temporizador);
    const i = await firstValueFrom(this.http.post<InicioGoogle>(this.config.api('/api/auth/google/inicio'), {})).catch(() => null);
    if (this.destruido || !i?.activo || !i.clientId || !i.nonce) return;
    this.inicio.set(i);
    this.temporizador = setTimeout(() => void this.renovar(), RENOVAR_MS);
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
      width: Math.min(400, Math.max(200, sitio.clientWidth)),
    });
    this.listo.set(true);
  }
}
