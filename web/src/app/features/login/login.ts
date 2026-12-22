import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { BARRIOS_PORTADA } from '../../core/geobase-portada';
import { Sesion } from '../../core/sesion';
import { EtiquetaSimulado } from '../../ui/etiqueta-simulado';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';

// Contornos de los barrios a escala, con el norte arriba
const ESCALA = 10_000;
const puntos = BARRIOS_PORTADA.flatMap((b) => b.anillo);
const OESTE = Math.min(...puntos.map(([x]) => x));
const NORTE = Math.max(...puntos.map(([, y]) => y));
const enPlano = ([x, y]: [number, number]) => [(x - OESTE) * ESCALA, (NORTE - y) * ESCALA].map((v) => Math.round(v));
const ANCHO = Math.max(...puntos.map((p) => enPlano(p)[0]));
const ALTO = Math.max(...puntos.map((p) => enPlano(p)[1]));
const CONTORNOS = BARRIOS_PORTADA.map((b) => `M${b.anillo.map(enPlano).join(' L')}Z`);
// Sitio a los lados y debajo para los nombres
const LADO = 70;
const PIE = 40;
const CAJA = { x: -LADO, y: -4, ancho: ANCHO + 2 * LADO, alto: ALTO + 4 + PIE };
/** Estos dos llevan el nombre debajo; el resto, a la izquierda. */
const DEBAJO = ['Puerto Bolívar', 'Las Brisas'];
/** Arranca en su borde izquierdo: centrado pisaría al barrio vecino. */
const INICIO = 'Las Brisas';
const NOMBRES = BARRIOS_PORTADA.map((b) => {
  const plano = b.anillo.map(enPlano);
  const xs = plano.map(([x]) => x);
  const ys = plano.map(([, y]) => y);
  const debajo = DEBAJO.includes(b.nombre);
  const inicio = b.nombre === INICIO;
  const x = debajo && !inicio ? (Math.min(...xs) + Math.max(...xs)) / 2 : Math.min(...xs);
  const y = debajo ? Math.max(...ys) : (Math.min(...ys) + Math.max(...ys)) / 2;
  return { nombre: b.nombre, debajo, inicio, x: ((x - CAJA.x) / CAJA.ancho) * 100, y: ((y - CAJA.y) / CAJA.alto) * 100 };
});
const suma = (clave: 'ovitrampas' | 'focos') => BARRIOS_PORTADA.reduce((s, b) => s + b[clave], 0);
const CIFRAS = [
  { nombre: 'barrios', valor: BARRIOS_PORTADA.length },
  { nombre: 'ovitrampas', valor: suma('ovitrampas') },
  { nombre: 'focos', valor: suma('focos') },
];

/** Solo rutas internas: evita que ?volver= lleve a otro sitio. */
export const destinoSeguro = (volver?: string) => (volver?.startsWith('/') && !volver.startsWith('//') ? volver : '/');

@Component({
  selector: 'app-login',
  imports: [EtiquetaSimulado, Logo, PieDemo, RouterLink],
  template: `
    <main class="marco">
      <section class="marca" aria-labelledby="titulo-marca">
        <header>
          <div class="rotulo">
            <app-logo />
            <p class="sobretitulo">Vigilancia del dengue en El Oro</p>
          </div>
          <h1 id="titulo-marca">AEDEX</h1>
        </header>
        <div class="mapa" [style.aspect-ratio]="proporcion">
          <svg class="barrios" [attr.viewBox]="vista" role="img" aria-label="Contorno de los cinco barrios simulados de Machala">
            @for (d of contornos; track $index) {
              <path [attr.d]="d" vector-effect="non-scaling-stroke" />
            }
          </svg>
          @for (n of nombres; track n.nombre) {
            <span class="nombre" [class.debajo]="n.debajo" [class.inicio]="n.inicio" [style.left.%]="n.x" [style.top.%]="n.y">{{ n.nombre }}</span>
          }
        </div>
        <div class="pie">
          <dl>
            @for (c of cifras; track c.nombre) {
              <div><dt>{{ c.nombre }}</dt><dd class="cifra">{{ c.valor }}</dd></div>
            }
          </dl>
          <app-etiqueta-simulado />
        </div>
      </section>

      <form (submit)="entrar($event, email.value, clave.value)" novalidate>
        <header>
          <h2>Entrar al panel</h2>
          <p class="suave">Para supervisión y administración.</p>
        </header>
        <div class="campos">
          <label for="email">Correo</label>
          <input #email id="email" type="email" autocomplete="username" required />
          <label for="password">Contraseña</label>
          <input #clave id="password" type="password" autocomplete="current-password" required />
          @if (motivo() && !error()) {
            <p class="aviso medio" role="status">{{ motivo() }}</p>
          }
          @if (error()) {
            <p class="aviso error" role="alert">{{ error() }}</p>
          }
          <button type="submit" class="principal" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
          <p class="suave privacidad"><a routerLink="/privacidad">Privacidad (versión provisional)</a></p>
        </div>
      </form>
    </main>
    <app-pie-demo />
  `,
  styles: `
    :host { display: grid; grid-template-rows: 1fr auto; place-items: center; min-height: 100dvh; padding: var(--espacio-6); }
    /* Las dos columnas comparten borde superior e inferior */
    .marco { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 360px); gap: var(--espacio-7); width: min(880px, 100%); }
    .marca, form { display: flex; flex-direction: column; gap: var(--espacio-5); min-width: 0; }
    .marca { justify-content: space-between; gap: var(--espacio-4); }
    header p { margin: 0; }
    .rotulo { display: flex; align-items: center; gap: var(--espacio-3); }
    app-logo { width: 32px; height: 32px; }
    h1 { font-size: var(--letra-cifra); line-height: 1.1; margin: var(--espacio-2) 0 0; }
    h2 { margin: 0 0 var(--espacio-1); }
    .mapa { position: relative; width: min(100%, 340px); margin: 0 auto; }
    .barrios { position: absolute; inset: 0; width: 100%; height: 100%; fill: none; stroke: var(--acento); stroke-width: 1.25; stroke-linejoin: round; }
    /* Nombres en HTML: no se encogen con el dibujo */
    .nombre { position: absolute; translate: calc(-100% - var(--espacio-1)) -50%; color: var(--suave); font-family: var(--fuente-mono); font-size: var(--letra-etiqueta); white-space: nowrap; }
    .nombre.debajo { translate: -50% var(--espacio-1); }
    .nombre.inicio { translate: var(--espacio-1) var(--espacio-1); }
    .pie { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--espacio-4); }
    dl { display: flex; gap: var(--espacio-6); margin: 0; }
    dl div { display: flex; flex-direction: column-reverse; }
    dt { color: var(--suave); font-size: var(--letra-etiqueta); }
    dd { margin: 0; color: var(--titulo); font-size: var(--letra-cifra-s); font-weight: 600; line-height: 1.2; }
    .campos { --control: var(--espacio-7); display: flex; flex-direction: column; gap: var(--espacio-3); }
    label { margin: var(--espacio-4) 0 0; }
    label:first-child { margin: 0; }
    .campos .aviso { margin: var(--espacio-2) 0 0; }
    button { margin: var(--espacio-5) 0 0; }
    .privacidad { margin: var(--espacio-3) 0 0; text-align: center; font-size: var(--letra-etiqueta); }

    @media (max-width: 640px) {
      :host { place-items: start stretch; padding: var(--espacio-5) var(--espacio-4); }
      .marco { grid-template-columns: minmax(0, 1fr); gap: var(--espacio-6); }
      h1 { font-size: var(--letra-cifra-s); }
      .mapa { width: 100%; }
      dl { gap: var(--espacio-5); }
      dd { font-size: var(--letra-seccion); }
    }
  `,
})
export class Login {
  protected readonly contornos = CONTORNOS;
  protected readonly cifras = CIFRAS;
  protected readonly nombres = NOMBRES;
  protected readonly vista = `${CAJA.x} ${CAJA.y} ${CAJA.ancho} ${CAJA.alto}`;
  protected readonly proporcion = `${CAJA.ancho} / ${CAJA.alto}`;
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  protected readonly motivo = this.sesion.motivo;
  /** Ruta a la que volver (?volver=). */
  readonly volver = input<string>();
  protected readonly error = signal('');
  protected readonly enviando = signal(false);

  async entrar(evento: Event, email: string, password: string): Promise<void> {
    evento.preventDefault();
    if (!email.trim() || !password) return this.error.set('Escribe tu correo y tu contraseña.');
    this.error.set('');
    this.enviando.set(true);
    try {
      const permitido = await this.sesion.entrar(email.trim(), password);
      await this.router.navigateByUrl(permitido ? destinoSeguro(this.volver()) : '/sin-acceso');
    } catch (e) {
      const estado = (e as HttpErrorResponse).status;
      this.error.set(
        estado === 401 || estado === 400
          ? 'Correo o contraseña incorrectos.'
          : estado === 403
            ? 'Tu cuenta está desactivada. Habla con administración.'
          : estado === 429
            ? 'Demasiados intentos. Espera un minuto y vuelve a probar.'
            : 'No se pudo conectar con el servidor. Comprueba que el gateway esté en marcha.',
      );
    } finally {
      this.enviando.set(false);
    }
  }
}
