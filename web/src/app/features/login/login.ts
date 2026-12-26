import { HttpErrorResponse } from '@angular/common/http';
import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, inject, input, signal, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { correoDe } from '../../core/google';
import { Graficos } from '../../core/graficos';
import { Sesion } from '../../core/sesion';
import { Tema } from '../../core/tema';
import { ATRIBUCION } from '../../relieve/datos-relieve';
import { Lectura, Relieve, admite3D } from '../../relieve/relieve';
import { AvisoGraficos } from '../../ui/aviso-graficos';
import { BotonGoogle } from '../../ui/boton-google';
import { Icono } from '../../ui/icono';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';
import { Reto, retoDe } from '../segundo-factor/api';
import { PasoIngreso } from '../segundo-factor/paso-ingreso';

const metros = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 });

/** Solo rutas internas: evita que ?volver= lleve a otro sitio. */
export const destinoSeguro = (volver?: string) => (volver?.startsWith('/') && !volver.startsWith('//') ? volver : '/');

function mensajeGoogle(estado: number, codigo?: string): string {
  if (codigo === 'PASSWORD_INCORRECTA') return 'Contraseña incorrecta.';
  if (codigo === 'SIN_CUENTA') return 'No hay una cuenta de AEDEX con ese correo. Pídela a administración.';
  if (codigo === 'OTRA_CUENTA_GOOGLE') return 'Esa cuenta de AEDEX ya está unida a otra cuenta de Google.';
  if (codigo === 'CORREO_SIN_VERIFICAR') return 'Google todavía no ha verificado ese correo.';
  if (estado === 401) return 'No se pudo confirmar con Google. Vuelve a elegir tu cuenta.';
  if (estado === 403) return 'Tu cuenta está desactivada. Habla con administración.';
  if (estado === 429) return 'Demasiados intentos. Espera unos minutos y vuelve a probar.';
  return 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.';
}

@Component({
  selector: 'app-login',
  imports: [AvisoGraficos, BotonGoogle, Icono, Logo, NgTemplateOutlet, PasoIngreso, PieDemo, Relieve, RouterLink],
  template: `
    @if (graficos.ligero()) {
      <div class="fondo"><ng-container [ngTemplateOutlet]="fija" /></div>
    } @else {
      <app-relieve modo="portada" (lectura)="lectura.set($event)"><ng-container [ngTemplateOutlet]="fija" /></app-relieve>
    }
    <ng-template #fija><img class="fija" [src]="tema.oscuro() ? 'relieve/entrada-oscura.webp' : 'relieve/entrada.webp'" alt="" /></ng-template>
    <main (pointermove)="acompanar($event)">
      <header class="marca">
        <p class="nombre"><app-logo /> AEDEX</p>
        <h1>Vigilancia del dengue en El Oro</h1>
      </header>

      @if (reto(); as r) {
        <app-paso-ingreso class="tarjeta" [reto]="r" (entrado)="seguir($event)" (salir)="volverAlInicio($event)" />
      }
      <form class="tarjeta" [hidden]="!!reto()" (submit)="entrar($event, email.value, clave.value)" novalidate aria-labelledby="titulo-entrar">
        @if (porUnir()) {
          <h2 id="titulo-entrar">Confirma tu contraseña</h2>
          <p class="suave para" role="status">Ese correo ya tiene una cuenta. Escribe su contraseña de AEDEX para unirla con Google. Solo se pide una vez.</p>
        } @else {
          <h2 id="titulo-entrar">Entrar al panel</h2>
          <p class="suave para">Para supervisión y administración.</p>
        }
        <label for="email">Correo</label>
        <input #email id="email" type="email" autocomplete="username" required [readOnly]="!!porUnir()" />
        <label for="password">Contraseña</label>
        <div class="secreto">
          <input #clave id="password" [type]="visible() ? 'text' : 'password'" autocomplete="current-password" required />
          <button type="button" class="mostrar" [attr.aria-pressed]="visible()" aria-controls="password" (click)="visible.set(!visible())">{{ visible() ? 'Ocultar' : 'Mostrar' }}<span class="solo-lectores"> la contraseña</span></button>
        </div>
        @if (motivo() && !error()) {
          <p class="aviso medio" role="status">{{ motivo() }}</p>
        }
        @if (error()) {
          <p class="aviso error" role="alert">{{ error() }}</p>
        }
        <button type="submit" class="principal" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : porUnir() ? 'Unir y entrar' : 'Entrar' }}</button>
        @if (porUnir()) {
          <button type="button" class="cancelar" [disabled]="enviando()" (click)="cancelarUnion()">Cancelar</button>
        }
        <app-boton-google [hidden]="!!porUnir()" (elegida)="conGoogle($event)" />
      </form>

      <app-aviso-graficos />
      <footer>
        <p class="lectura" aria-hidden="true">
          @if (lectura(); as l) {
            <app-icono nombre="mapa" />
            @if (l.canton) {
              <strong>{{ l.canton }}</strong>
            } @else {
              <strong>{{ l.metros < 1 ? 'Golfo de Guayaquil' : 'Fuera de El Oro' }}</strong>
            }
            @if (l.metros >= 1) {
              <span>{{ altura(l.metros) }} m de altura</span>
            }
          }
        </p>
        <div class="legal">
          <span>{{ atribucion }}</span>
          @if (puede3d) {
            <button type="button" class="enlace" (click)="alternar3D()">{{ graficos.ligero() ? 'Activar 3D' : 'Desactivar 3D' }}</button>
          }
          <a routerLink="/privacidad">Privacidad</a>
          <app-pie-demo />
        </div>
      </footer>
    </main>
  `,
  styles: `
    :host { position: relative; display: block; min-height: 100dvh; overflow: hidden; isolation: isolate; }
    /* Aquí se desvanece la escena entera, no solo el formulario */
    :host { view-transition-name: pantalla; }
    main { view-transition-name: none; }
    app-relieve, .fondo { position: fixed; inset: 0; z-index: -1; }
    .fondo { background: var(--rel-cielo); animation: aparecer 500ms ease both; }
    @keyframes aparecer { from { opacity: 0; } }
    app-aviso-graficos { position: absolute; right: var(--espacio-8); bottom: var(--espacio-8); }
    .enlace { padding: 0 var(--espacio-2); border: 0; background: transparent; color: var(--acento-texto); font-size: inherit; }
    .legal a { display: inline-flex; align-items: center; min-height: var(--control); }
    .fija { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
    main { display: grid; grid-template: auto 1fr auto / minmax(0, 1fr); min-height: 100dvh; padding: var(--espacio-7) var(--espacio-8) var(--espacio-5); pointer-events: none; }
    main > *, .legal > * { pointer-events: auto; }
    .marca { justify-self: start; }
    .nombre { display: flex; align-items: center; gap: var(--espacio-3); margin: 0 0 var(--espacio-4); color: var(--titulo); font: 600 var(--letra-seccion)/1 var(--fuente-titulo); letter-spacing: 0.02em; }
    app-logo { width: 40px; height: 40px; }
    h1 { max-width: 13ch; margin: 0; font-size: var(--letra-portada); font-weight: 500; line-height: 1.04; letter-spacing: -0.035em; }
    .tarjeta { align-self: end; justify-self: start; display: flex; flex-direction: column; width: min(384px, 100%); margin: var(--espacio-6) 0 var(--espacio-5); padding: var(--espacio-5); border: 1px solid var(--borde); border-radius: var(--radio-l); background: var(--vidrio); box-shadow: var(--sombra-alta); --control: var(--espacio-7); }
    .tarjeta[hidden] { display: none; }
    h2 { margin: 0; }
    .para { margin: var(--espacio-1) 0 0; }
    label { margin: var(--espacio-4) 0 var(--espacio-2); }
    .secreto { position: relative; display: flex; }
    .secreto input { flex: 1; min-width: 0; padding-right: var(--espacio-9); }
    .mostrar { position: absolute; right: var(--espacio-1); top: var(--espacio-1); bottom: var(--espacio-1); min-height: 0; padding: 0 var(--espacio-3); border: 0; background: transparent; color: var(--acento-texto); }
    .aviso { margin: var(--espacio-4) 0 0; }
    .principal { margin: var(--espacio-5) 0 0; }
    .cancelar { margin: var(--espacio-3) 0 0; }
    footer { display: flex; align-items: center; margin: 0 calc(-1 * var(--espacio-8)) calc(-1 * var(--espacio-5)); padding: var(--espacio-2) var(--espacio-8); background: var(--vidrio); color: var(--texto); justify-content: space-between; gap: var(--espacio-5); min-height: 40px; font-size: var(--letra-detalle); }
    .lectura { display: flex; align-items: center; gap: var(--espacio-2); margin: 0; min-width: 280px; pointer-events: none; }
    .lectura strong { font-family: var(--fuente-titulo); font-weight: 600; }
    .legal { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--espacio-1) var(--espacio-4); margin-left: auto; color: var(--suave); }
    app-pie-demo { padding: 0; }

    .marca, .tarjeta { animation: llegar var(--entrada) both; }
    .tarjeta { animation-delay: 90ms; }
    @keyframes llegar { from { opacity: 0; translate: 0 18px; } }

    @media (max-width: 45em) {
      main { padding: var(--espacio-5) var(--espacio-4) var(--espacio-4); }
      .tarjeta { width: 100%; }
      footer { margin: 0 calc(-1 * var(--espacio-4)) calc(-1 * var(--espacio-4)); padding: var(--espacio-3) var(--espacio-4); }
      app-aviso-graficos { position: static; margin: 0 0 var(--espacio-4); }
      .lectura { display: none; }
      .legal { justify-content: flex-start; margin: 0; }
    }
    @media (max-height: 760px) and (min-width: 45.0625em) {
      main { padding-top: var(--espacio-5); }
      .tarjeta { margin-top: var(--espacio-4); }
      h1 { max-width: none; font-size: var(--letra-cifra-s); }
      .nombre { margin-bottom: var(--espacio-2); }
    }
  `,
})
export class Login {
  private readonly relieve = viewChild(Relieve);
  private readonly google = viewChild.required(BotonGoogle);
  private readonly correo = viewChild.required<ElementRef<HTMLInputElement>>('email');
  private readonly clave = viewChild.required<ElementRef<HTMLInputElement>>('clave');
  protected readonly tema = inject(Tema);
  protected readonly graficos = inject(Graficos);
  protected readonly puede3d = admite3D();
  protected readonly atribucion = ATRIBUCION;
  protected readonly lectura = signal<Lectura | null>(null);
  protected readonly visible = signal(false);
  protected readonly altura = (m: number) => metros.format(m);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  protected readonly motivo = this.sesion.motivo;
  /** Ruta a la que volver (?volver=). */
  readonly volver = input<string>();
  protected readonly error = signal('');
  protected readonly enviando = signal(false);
  /** Token de Google de un correo que ya tiene cuenta: falta su contraseña para unirlos. */
  protected readonly porUnir = signal('');
  /** La cuenta pide un segundo paso: el primero ya se superó, pero todavía no hay sesión. */
  protected readonly reto = signal<Reto | null>(null);

  protected alternar3D(): void {
    this.lectura.set(null);
    this.graficos.alternar();
  }

  protected acompanar(e: PointerEvent): void {
    this.relieve()?.inclinar((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  }

  /** La persona eligió su cuenta en el botón de Google. */
  protected async conGoogle(googleToken: string): Promise<void> {
    if (this.enviando()) return;
    await this.intentarConGoogle(googleToken);
  }

  protected async seguir(permitido: boolean): Promise<void> {
    await this.router.navigateByUrl(permitido ? destinoSeguro(this.volver()) : '/sin-acceso');
  }

  protected volverAlInicio(motivo: string): void {
    this.reto.set(null);
    this.error.set(motivo);
    // Si se había entrado con Google, su token ya se gastó
    void this.google().renovar();
  }

  private pasarAlSegundo(reto: Reto): void {
    this.porUnir.set('');
    this.error.set('');
    // La contraseña no se queda escrita detrás del segundo paso
    this.clave().nativeElement.value = '';
    this.reto.set(reto);
  }

  protected cancelarUnion(): void {
    this.porUnir.set('');
    this.error.set('');
    this.clave().nativeElement.value = '';
  }

  private async intentarConGoogle(googleToken: string, password?: string): Promise<void> {
    this.error.set('');
    this.enviando.set(true);
    try {
      const permitido = await this.sesion.entrarConGoogle(googleToken, password);
      await this.router.navigateByUrl(permitido ? destinoSeguro(this.volver()) : '/sin-acceso');
    } catch (e) {
      const { status, error } = e as HttpErrorResponse;
      const reto = retoDe(e);
      if (reto) return this.pasarAlSegundo(reto);
      if (error?.codigo === 'CORREO_CON_CUENTA') return this.pedirContrasena(googleToken);
      // El token venció o ya se usó: hay que elegir la cuenta otra vez
      if (status === 401) {
        this.cancelarUnion();
        void this.google().renovar();
      }
      this.error.set(mensajeGoogle(status, error?.codigo));
    } finally {
      this.enviando.set(false);
    }
  }

  private pedirContrasena(googleToken: string): void {
    this.porUnir.set(googleToken);
    this.correo().nativeElement.value = correoDe(googleToken);
    this.clave().nativeElement.value = '';
    this.clave().nativeElement.focus();
  }

  async entrar(evento: Event, email: string, password: string): Promise<void> {
    evento.preventDefault();
    if (this.porUnir()) {
      if (!password) return this.error.set('Escribe tu contraseña de AEDEX.');
      return this.intentarConGoogle(this.porUnir(), password);
    }
    if (!email.trim() || !password) return this.error.set('Escribe tu correo y tu contraseña.');
    this.error.set('');
    this.enviando.set(true);
    try {
      const permitido = await this.sesion.entrar(email.trim(), password);
      await this.router.navigateByUrl(permitido ? destinoSeguro(this.volver()) : '/sin-acceso');
    } catch (e) {
      const reto = retoDe(e);
      if (reto) return this.pasarAlSegundo(reto);
      const estado = (e as HttpErrorResponse).status;
      this.error.set(
        estado === 401 || estado === 400
          ? 'Correo o contraseña incorrectos.'
          : estado === 403
            ? 'Tu cuenta está desactivada. Habla con administración.'
          : estado === 429
            ? 'Demasiados intentos. Espera un minuto y vuelve a probar.'
            : 'No se pudo conectar con el servidor. Revisa tu conexión e inténtalo de nuevo.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
