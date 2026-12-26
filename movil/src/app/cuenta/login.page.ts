import { HttpErrorResponse } from '@angular/common/http';
import { Component, Injectable, inject, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IonContent } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { AyudaInstalar } from '../componentes/ayuda-instalar';
import { BotonGoogle } from '../componentes/boton-google';
import { DatosLocales } from '../core/datos-locales';
import { correoDe } from '../core/google';
import { tomarVuelta } from '../core/google-redireccion';
import { mensajeError } from '../core/mensajes';
import { Reto, retoDe } from '../core/segundo-factor';
import { Sesion } from '../core/sesion';
import { UiBanner, UiBoton, UiCampo } from '../ui';
import { UiCurvas } from '../ui/curvas';
import { UiLogo } from '../ui/logo';
import { PasoIngreso } from './paso-ingreso';

/** Al abrir la app la marca se dibuja una sola vez, no cada vez que se vuelve a la entrada. */
@Injectable({ providedIn: 'root' })
export class Apertura {
  private vista = false;
  primera(): boolean {
    return !this.vista && (this.vista = true);
  }
}

/** Lo que falta para entrar con Google: aceptar la cuenta nueva, o la contraseña de la que ya existe. */
interface PasoGoogle {
  paso: 'crear' | 'unir';
  token: string;
  correo: string;
}

const MOTIVOS_GOOGLE: Record<string, string> = {
  OTRA_CUENTA_GOOGLE: 'Esa cuenta de AEDEX ya está unida a otra cuenta de Google.',
  CORREO_SIN_VERIFICAR: 'Google todavía no ha verificado ese correo.',
};

@Component({
  selector: 'app-login',
  imports: [Aviso, AyudaInstalar, BotonGoogle, FormsModule, PasoIngreso, RouterLink, IonContent, UiBanner, UiBoton, UiCampo, UiLogo, UiCurvas],
  styles: `
    h1, p { margin: 0; }
    .entrada { position: relative; display: flex; flex-direction: column; gap: var(--espacio-5); min-height: 100%;
      padding: calc(var(--espacio-7) + var(--espacio-5)) var(--espacio-5) var(--espacio-5); }
    .marca { display: grid; justify-items: start; gap: var(--espacio-2); margin-bottom: var(--espacio-4); }
    .marca ui-logo { width: 56px; height: 56px; color: var(--titulo); }
    .marca h1 { font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); letter-spacing: -0.02em; line-height: 1.15; color: var(--titulo); }
    .marca p { font-size: var(--letra-cuerpo); color: var(--suave); }
    form { display: grid; gap: var(--espacio-4); }
    form > :last-child { justify-self: stretch; }
    form h2 { margin: 0; font-size: var(--letra-seccion); color: var(--titulo); }
    .pie { margin-top: auto; font-size: var(--letra-detalle); text-align: center; }
  `,
  template: `
    @if (error()) { <app-aviso [texto]="error()" (cerrar)="error.set('')" /> }
    <ion-content>
      <div class="entrada ui-bienvenida">
        <ui-curvas [trazar]="alAbrir" />
        <header class="marca">
          <ui-logo [dibujar]="alAbrir && !dentro()" [onda]="dentro()" />
          <h1>AEDEX</h1>
          <p>Vigilancia del dengue en El Oro</p>
        </header>
        @if (desactivada() !== null) {
          <ui-banner tono="error" titulo="Tu cuenta está desactivada">
            Habla con administración.
            @if (desactivada(); as n) {
              Hay {{ n }} {{ n === 1 ? 'registro sin enviar guardado' : 'registros sin enviar guardados' }} en este teléfono.
              No desinstales la app ni borres sus datos.
            }
          </ui-banner>
        } @else if (sesion.expirada()) {
          <ui-banner tono="alerta" [titulo]="sesion.cambiada() ? 'Tu cuenta cambió' : 'Tu sesión terminó'">Entra de nuevo. Lo que no se envió sigue guardado en este teléfono.</ui-banner>
        }
        @if (reto(); as r) {
          <app-paso-ingreso [reto]="r" (entrado)="abrirApp()" (salir)="volverAlInicio($event)" />
        } @else if (google(); as g) {
          <form (ngSubmit)="completarGoogle()">
            @if (g.paso === 'crear') {
              <h2>Crear tu cuenta</h2>
              <p>No hay una cuenta de AEDEX con {{ g.correo || 'ese correo' }}. ¿Crear una de ciudadanía? Google nos da tu nombre, tu correo y un identificador, y eso es lo que guardamos. <a routerLink="/privacidad">Aviso de privacidad</a></p>
            } @else {
              <h2>Confirma tu contraseña</h2>
              <p>{{ g.correo || 'Ese correo' }} ya tiene una cuenta. Escribe su contraseña de AEDEX para unirla con Google. Solo se pide una vez.</p>
              <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [error]="errorClave()" [(valor)]="claveGoogle" />
            }
            <button uiBoton principal type="submit" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : g.paso === 'crear' ? 'Crear cuenta' : 'Unir y entrar' }}</button>
            <button uiBoton variante="texto" type="button" [disabled]="enviando()" (click)="cancelarGoogle()">Cancelar</button>
          </form>
        } @else {
          <form (ngSubmit)="entrar()">
            <ui-campo etiqueta="Correo" tipo="email" autocompletar="username" modo="email" [error]="errorCorreo()" [(valor)]="email" />
            <ui-campo etiqueta="Contraseña" tipo="password" autocompletar="current-password" [error]="errorClave()" [(valor)]="password" />
            <button uiBoton principal type="submit" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
            <button uiBoton variante="secundario" type="button" routerLink="/registro">Crear cuenta</button>
          </form>
        }
        <app-boton-google [hidden]="!!google() || !!reto()" (elegida)="conGoogle($event)" (fallo)="error.set($event)" />
        <app-ayuda-instalar />
        <p class="pie"><a routerLink="/privacidad">Aviso de privacidad</a></p>
      </div>
    </ion-content>
  `,
})
export class LoginPage {
  readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly datos = inject(DatosLocales);
  readonly alAbrir = inject(Apertura).primera();
  /** Entró bien: el agua del logotipo hace una onda mientras se abre la primera pantalla. */
  readonly dentro = signal(false);
  email = '';
  password = '';
  readonly enviando = signal(false);
  /** Lo que no es de un campo: conexión o servidor. */
  readonly error = signal('');
  readonly errorCorreo = signal('');
  readonly errorClave = signal('');
  /** Cuántos registros hay sin enviar en el teléfono, si el servidor dijo que la cuenta está desactivada. */
  readonly desactivada = signal<number | null>(null);

  private readonly boton = viewChild.required(BotonGoogle);
  readonly google = signal<PasoGoogle | null>(null);
  claveGoogle = '';
  /** La cuenta pide un segundo paso: el primero ya se superó, pero todavía no hay sesión. */
  readonly reto = signal<Reto | null>(null);

  /** Aquí y no al construir: la pantalla queda en memoria y al volver hace falta un nonce vigente. */
  ionViewWillEnter(): void {
    void this.boton().preparar();
    // Se vuelve de la página de Google (app instalada en iPhone)
    const vuelta = tomarVuelta();
    if (vuelta?.motivo) this.error.set(vuelta.motivo);
    if (vuelta?.token) void this.conGoogle(vuelta.token);
  }

  /** La persona eligió su cuenta de Google. */
  conGoogle(token: string): Promise<void> {
    return this.intentarConGoogle(token);
  }

  async completarGoogle(): Promise<void> {
    const g = this.google();
    if (!g || this.enviando()) return;
    if (g.paso === 'crear') return this.intentarConGoogle(g.token, { crear: true });
    this.errorClave.set(this.claveGoogle ? '' : 'Escribe tu contraseña.');
    if (this.claveGoogle) await this.intentarConGoogle(g.token, { password: this.claveGoogle });
  }

  cancelarGoogle(): void {
    this.google.set(null);
    this.claveGoogle = '';
    this.errorClave.set('');
    this.error.set('');
  }

  /** La sesión ya está abierta. */
  async abrirApp(): Promise<void> {
    this.reto.set(null);
    this.dentro.set(true);
    await this.router.navigateByUrl('/', { replaceUrl: true });
  }

  volverAlInicio(motivo: string): void {
    this.reto.set(null);
    this.error.set(motivo);
    // Si se había entrado con Google, su token ya se gastó
    void this.boton().preparar();
  }

  /** `false` si el error no pide un segundo paso. */
  private pasarAlSegundo(e: unknown): boolean {
    const reto = retoDe(e);
    if (!reto) return false;
    this.cancelarGoogle();
    // La contraseña no se queda en memoria detrás del segundo paso
    this.password = '';
    this.reto.set(reto);
    return true;
  }

  private async intentarConGoogle(token: string, extra: { crear?: boolean; password?: string } = {}): Promise<void> {
    if (this.enviando()) return;
    this.error.set('');
    this.errorCorreo.set('');
    this.errorClave.set('');
    this.desactivada.set(null);
    this.enviando.set(true);
    try {
      await this.sesion.entrarConGoogle(token, extra);
      this.cancelarGoogle();
      this.password = '';
      this.dentro.set(true);
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } catch (e) {
      if (!this.pasarAlSegundo(e)) await this.explicarGoogle(e, token);
    } finally {
      this.enviando.set(false);
    }
  }

  private async explicarGoogle(e: unknown, token: string): Promise<void> {
    const { status = 0, error } = e instanceof HttpErrorResponse ? e : {};
    const codigo: string = error?.codigo ?? '';
    if (codigo === 'SIN_CUENTA') return this.google.set({ paso: 'crear', token, correo: correoDe(token) });
    if (codigo === 'CORREO_CON_CUENTA') return this.google.set({ paso: 'unir', token, correo: correoDe(token) });
    if (codigo === 'PASSWORD_INCORRECTA') return this.errorClave.set('Contraseña incorrecta.');
    if (status === 401) {
      // El token venció o ya se usó: hay que elegir la cuenta otra vez
      this.cancelarGoogle();
      void this.boton().preparar();
      return this.error.set('No se pudo confirmar con Google. Vuelve a elegir tu cuenta.');
    }
    if (status === 403 && !codigo) {
      this.cancelarGoogle();
      return this.desactivada.set((await this.datos.resumen()).sinEnviar);
    }
    this.error.set(MOTIVOS_GOOGLE[codigo] ?? mensajeError(e));
  }

  async entrar(): Promise<void> {
    this.error.set('');
    this.errorCorreo.set(this.email ? '' : 'Escribe tu correo.');
    this.errorClave.set(this.password ? '' : 'Escribe tu contraseña.');
    if (!this.email || !this.password) return;
    this.enviando.set(true);
    this.desactivada.set(null);
    try {
      await this.sesion.entrar(this.email.trim(), this.password);
      this.password = '';
      this.dentro.set(true);
      await this.router.navigateByUrl('/', { replaceUrl: true });
    } catch (e) {
      if (this.pasarAlSegundo(e)) return;
      const estado = e instanceof HttpErrorResponse ? e.status : 0;
      // Solo pasa con la contraseña correcta. La cola no se toca: se envía al reactivar la cuenta
      if (estado === 403) return this.desactivada.set((await this.datos.resumen()).sinEnviar);
      if (estado === 401) return this.errorClave.set('Correo o contraseña incorrectos.');
      this.error.set(mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
