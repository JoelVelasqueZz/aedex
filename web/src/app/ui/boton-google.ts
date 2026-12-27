import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../core/config';
import { CARGAR_GOOGLE, InicioGoogle } from '../core/google';
import { Tema } from '../core/tema';

/** El nonce del servidor dura 30 minutos: se pide otro antes de que venza. */
const RENOVAR_MS = 25 * 60_000;
/** Límites de Google para el ancho de su botón, en px. */
const ANCHO = { min: 200, max: 400 };

/**
 * El botón oficial de Google. Pregunta al servidor si está activo; si no lo está, o si Google no
 * carga, no se ve nada. Entrega el token tal cual: quien lo comprueba es el servidor.
 */
@Component({
  selector: 'app-boton-google',
  template: `
    @if (listo() && separador()) {
      <p class="suave">o</p>
    }
    <div #sitio [class.oscuro]="tema.oscuro()"></div>
  `,
  styles: `
    :host { display: block; }
    :host([hidden]) { display: none; }
    p { margin: var(--espacio-3) 0; text-align: center; }
    /* color-scheme claro: si no, el navegador pinta de blanco el fondo del marco de Google en el tema oscuro.
       El ancho lo pone el botón de Google, y el borde lo rodea sin taparlo. */
    div { display: grid; margin: 0 auto; width: fit-content; color-scheme: light; }
    div:empty { display: none; }
    /* Rectangular, con las esquinas y el borde de los demás botones: el de Google las trae más cerradas */
    div { position: relative; overflow: hidden; border-radius: var(--radio-s); }
    div:not(.oscuro)::after { content: ''; position: absolute; inset: 0; border: 1px solid var(--borde-control); border-radius: var(--radio-s); pointer-events: none; }
    .oscuro { border: 1px solid var(--borde-control); }
  `,
})
export class BotonGoogle {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  private readonly cargar = inject(CARGAR_GOOGLE);
  protected readonly tema = inject(Tema);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  /** El del hueco, para igualar al botón «Entrar». 0 hasta que se mide o si está oculto. */
  private readonly ancho = signal(0);
  private espera?: ReturnType<typeof setTimeout>;
  private conectado: InicioGoogle | null = null;
  private readonly sitio = viewChild.required<ElementRef<HTMLElement>>('sitio');
  private readonly inicio = signal<InicioGoogle | null>(null);
  private temporizador?: ReturnType<typeof setTimeout>;
  private destruido = false;

  readonly separador = input(true);
  protected readonly listo = signal(false);
  /** El token que dio Google. */
  readonly elegida = output<string>();

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destruido = true;
      clearTimeout(this.temporizador);
      clearTimeout(this.espera);
    });
    if (typeof ResizeObserver !== 'undefined') {
      const ojo = new ResizeObserver(() => {
        clearTimeout(this.espera);
        // La primera medida, al momento; las siguientes, cuando el tamaño deja de cambiar
        this.espera = setTimeout(() => this.medir(), this.ancho() ? 150 : 0);
      });
      ojo.observe(this.host);
      inject(DestroyRef).onDestroy(() => ojo.disconnect());
    }
    effect(() => {
      const i = this.inicio();
      const oscuro = this.tema.oscuro();
      const ancho = this.ancho() || ANCHO.max;
      if (i?.activo) void this.dibujar(i, oscuro, ancho);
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

  private medir(): void {
    const hueco = Math.floor(this.host.clientWidth);
    if (hueco) this.ancho.set(Math.min(ANCHO.max, Math.max(ANCHO.min, hueco)));
  }

  private async dibujar(inicio: InicioGoogle, oscuro: boolean, ancho: number): Promise<void> {
    const google = await this.cargar().catch(() => null);
    if (!google || this.destruido) return;
    const sitio = this.sitio().nativeElement;
    // Cambiar de tema o de ancho solo redibuja: la conexión con Google es la misma
    if (this.conectado !== inicio) {
      this.conectado = inicio;
      google.initialize({
        client_id: inicio.clientId!,
        nonce: inicio.nonce!,
        ux_mode: 'popup',
        auto_select: false,
        callback: ({ credential }) => {
          if (credential && !this.destruido) this.elegida.emit(credential);
        },
      });
    }
    sitio.replaceChildren();
    google.renderButton(sitio, {
      type: 'standard',
      theme: oscuro ? 'filled_black' : 'outline',
      size: 'large',
      text: 'continue_with',
      shape: 'rectangular',
      logo_alignment: 'center',
      locale: 'es-419',
      // El borde del tema oscuro va por fuera y cuenta en el ancho
      width: ancho - (oscuro ? 2 : 0),
    });
    this.listo.set(true);
  }
}
