import { HttpClient } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, effect, inject, input, output, signal, viewChild } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { urlApi } from '../core/api';
import { CARGAR_GOOGLE, GOOGLE_NATIVO, InicioGoogle } from '../core/google';
import { RedireccionGoogle } from '../core/google-redireccion';
import { mensajeError } from '../core/mensajes';
import { Tema } from '../core/tema';
import { UiBoton } from '../ui';

/** El nonce del servidor dura 30 minutos: se pide otro antes de que venza. */
const RENOVAR_MS = 25 * 60_000;
/** Límites de Google para el ancho de su botón, en px. */
const ANCHO = { min: 200, max: 400 };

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
    /* En Android el botón es nuestro: mismo aspecto que el de Google, con el alto táctil de la app */
    button { width: 100%; max-width: 400px; border: 1px solid var(--google-borde); border-radius: var(--radio-s); background: var(--google-fondo); color: var(--google-texto); }
    img { width: 20px; height: 20px; }
    /* color-scheme claro: si no, el navegador pinta de blanco el fondo del marco de Google en el tema oscuro.
       El ancho lo pone el botón de Google, y el borde lo rodea sin taparlo. */
    div { display: grid; width: fit-content; color-scheme: light; }
    div:empty { display: none; }
    /* Rectangular, con las esquinas y el borde de los demás botones: el de Google las trae más cerradas */
    div { position: relative; overflow: hidden; border-radius: var(--radio-s); }
    div:not(.oscuro)::after { content: ''; position: absolute; inset: 0; border: 1px solid var(--borde-control); border-radius: var(--radio-s); pointer-events: none; }
    .oscuro { border: 1px solid var(--borde-control); }
  `,
  template: `
    @if (listo()) {
      @if (separador()) { <p>o</p> }
      @if (redireccion.aplica && !redireccion.permitida) {
        <p class="ui-texto">Google no funciona en la app añadida a la pantalla de inicio. Entra con tu correo, o abre AEDEX en Safari.</p>
      } @else if (nativo.disponible || redireccion.aplica) {
        <button uiBoton variante="secundario" type="button" [disabled]="abriendo()" (click)="abrir()"><img src="assets/google.svg" alt="" />Continuar con Google</button>
      }
    }
    <div #sitio [class.oscuro]="tema.actual().oscuro"></div>
  `,
})
export class BotonGoogle {
  private readonly http = inject(HttpClient);
  private readonly cargar = inject(CARGAR_GOOGLE);
  protected readonly nativo = inject(GOOGLE_NATIVO);
  protected readonly redireccion = inject(RedireccionGoogle);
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
      const { oscuro } = this.tema.actual();
      const ancho = this.ancho() || ANCHO.max;
      if (i && !this.nativo.disponible && !this.redireccion.aplica) void this.dibujar(i, oscuro, ancho);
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
    if (this.nativo.disponible || this.redireccion.aplica) this.listo.set(true);
    else this.temporizador = setTimeout(() => void this.preparar(), RENOVAR_MS);
    return i;
  }

  /** En Android se pide un nonce nuevo en cada toque: el teléfono pudo pasar horas dormido. */
  protected async abrir(): Promise<void> {
    if (this.abriendo()) return;
    this.abriendo.set(true);
    try {
      const i = await this.pedirInicio();
      // La página se va a Google: la respuesta llega al volver a abrirse
      if (i && this.redireccion.aplica) return this.redireccion.ir(i.clientId!, i.nonce!);
      const token = i && (await this.nativo.elegir(i.clientId!, i.nonce!));
      if (token) this.elegida.emit(token);
    } catch (e) {
      this.fallo.emit(mensajeError(e));
    } finally {
      this.abriendo.set(false);
    }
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
