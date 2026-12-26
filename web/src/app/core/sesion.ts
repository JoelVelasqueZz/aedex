import { HttpClient } from '@angular/common/http';
import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Config } from './config';
import type { Prueba } from '../features/segundo-factor/api';

export const ROLES_PANEL = ['SUPERVISOR', 'ADMIN'];
/** Con cuánta antelación se avisa de que la sesión vence. */
export const AVISO_MS = 2 * 60_000;
/** Tiempo sin actividad tras el cual se cierra la sesión. Cambiar solo esta constante. */
export const INACTIVIDAD_MS = 15 * 60_000;
/** Con cuánta antelación se avisa del cierre por inactividad. */
export const AVISO_INACTIVIDAD_MS = 60_000;
/** Eventos del documento que cuentan como actividad. El movimiento del puntero se filtra aparte. */
export const EVENTOS_ACTIVIDAD = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
/** La actividad se registra como mucho una vez en este tiempo. */
const PAUSA_ACTIVIDAD_MS = 1_000;

/** Clave de sessionStorage y nombre del canal entre pestañas. */
export const CLAVE_SESION = 'aedex-sesion';

export interface Usuario {
  id: string;
  email: string;
  rol: string;
  /** Vencimiento en segundos desde 1970. */
  exp: number;
}

/** Lee los claims sin comprobar la firma: eso lo hacen los servicios. */
export function decodificarToken(token: string): Usuario | null {
  try {
    const carga = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const c = JSON.parse(atob(carga));
    if (!c.sub || !c.rol || !c.exp) return null;
    return { id: String(c.sub), email: String(c.email ?? ''), rol: c.rol, exp: c.exp };
  } catch {
    return null;
  }
}

/** Lo que dice el login cuando el gateway corta la sesión (401 con `codigo: "CUENTA_CAMBIADA"`). */
export const motivoDe401 = (cuerpo: unknown): string =>
  (cuerpo as { codigo?: string } | null)?.codigo === 'CUENTA_CAMBIADA' ? 'Tu cuenta cambió. Entra de nuevo.' : '';

/** Lo guardado, sin validar. */
function leer(): { token?: unknown; actividad?: unknown } {
  try {
    return JSON.parse(sessionStorage.getItem(CLAVE_SESION) ?? 'null') ?? {};
  } catch {
    return {};
  }
}

/**
 * El token y la hora de la última actividad quedan en `sessionStorage`: recargar no pide entrar,
 * pero tampoco alarga los 15 minutos. Nunca en `localStorage`. Si el almacenamiento falla, sigue en
 * memoria. auth-service no emite refresh token, así que al vencer se vuelve al login.
 */
@Injectable({ providedIn: 'root' })
export class Sesion {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);
  private readonly config = inject(Config);
  private readonly actual = signal<Usuario | null>(null);
  private readonly aviso = signal(false);
  private readonly inactiva = signal(false);
  private readonly porque = signal('');
  private readonly sinPanel = signal<string | null>(null);
  private temporizadores: ReturnType<typeof setTimeout>[] = [];
  private temporizadoresInactividad: ReturnType<typeof setTimeout>[] = [];
  /** Hora de la última actividad real. */
  private actividad = 0;
  private puntero: { x: number; y: number } | null = null;
  private canal: BroadcastChannel | null = null;
  private readonly alActividad = () => this.registrarActividad();
  private readonly alMover = (e: PointerEvent) => this.registrarMovimiento(e);
  private readonly alVolver = () => void this.cerrarSiInactiva();

  readonly usuario = this.actual.asReadonly();
  readonly porVencer = this.aviso.asReadonly();
  /** `true` mientras se muestra el aviso de cierre por inactividad. */
  readonly porInactividad = this.inactiva.asReadonly();
  /** Por qué se cerró la sesión, para decirlo en el login. */
  readonly motivo = this.porque.asReadonly();
  /** Rol de la última cuenta válida que no puede usar el panel. Solo en memoria: su token ya se descartó. */
  readonly rechazado = this.sinPanel.asReadonly();
  token: string | null = null;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.soltar());
  }

  /** `false` si las credenciales valen pero el rol no puede usar el panel. */
  async entrar(email: string, password: string): Promise<boolean> {
    return this.aceptar('/api/auth/login', { email, password });
  }

  /**
   * Con el token de Google, que comprueba el servidor. El panel nunca crea cuentas (`crear: false`).
   * `password` solo la primera vez, para unir Google a una cuenta que ya existe.
   */
  entrarConGoogle(googleToken: string, password?: string): Promise<boolean> {
    return this.aceptar('/api/auth/google', { googleToken, crear: false, ...(password && { password }) });
  }

  /** Segundo paso del ingreso: el ticket que dio el primero, más un código. */
  verificar(pendiente: string, prueba: Prueba): Promise<boolean> {
    return this.aceptar('/api/auth/segundo-factor', { pendiente, ...prueba });
  }

  private async aceptar(ruta: string, cuerpo: object): Promise<boolean> {
    const r = await firstValueFrom(this.http.post<{ accessToken: string }>(this.config.api(ruta), cuerpo));
    const rol = decodificarToken(r.accessToken)?.rol ?? '';
    const permitido = ROLES_PANEL.includes(rol);
    this.usar(permitido ? r.accessToken : null);
    if (!permitido) this.sinPanel.set(rol);
    return permitido;
  }

  usar(token: string | null): void {
    this.fijar(token, Date.now());
    this.guardar();
  }

  /** Recupera la sesión tras recargar, con el tiempo que le quedaba. Lo que no sirve se borra. */
  restaurar(): void {
    const { token, actividad } = leer();
    const usuario = typeof token === 'string' ? decodificarToken(token) : null;
    const ahora = Date.now();
    const vale =
      !!usuario &&
      ROLES_PANEL.includes(usuario.rol) &&
      usuario.exp * 1000 > ahora &&
      typeof actividad === 'number' &&
      actividad <= ahora &&
      ahora - actividad < INACTIVIDAD_MS;
    if (vale) this.fijar(token as string, actividad);
    else this.usar(null);
  }

  /** Cierre pedido por la persona: también en las pestañas duplicadas de esta. */
  salir(): void {
    const usuario = this.actual();
    if (usuario) this.canal?.postMessage({ salir: usuario.id });
    this.usar(null);
  }

  /** Reinicia la cuenta de inactividad; con el aviso a la vista no cuenta: hay que elegir en el diálogo. */
  registrarActividad(): void {
    if (!this.actual() || this.cerrarSiInactiva() || this.inactiva()) return;
    if (Math.abs(Date.now() - this.actividad) < PAUSA_ACTIVIDAD_MS) return;
    this.renovar();
  }

  /** Respuesta al diálogo: seguir conectado. */
  seguir(): void {
    if (!this.actual() || this.cerrarSiInactiva()) return;
    this.renovar();
  }

  private fijar(token: string | null, actividad: number): void {
    this.soltar();
    const usuario = token ? decodificarToken(token) : null;
    this.token = usuario ? token : null;
    this.actividad = usuario ? actividad : 0;
    this.actual.set(usuario);
    this.porque.set('');
    this.sinPanel.set(null);
    if (!usuario) return;
    this.escuchar(usuario.id);
    this.programarInactividad();
    const falta = usuario.exp * 1000 - Date.now();
    this.temporizadores = [
      setTimeout(() => this.aviso.set(true), Math.max(0, falta - AVISO_MS)),
      setTimeout(() => this.expirar(), Math.max(0, falta)),
    ];
  }

  private guardar(): void {
    try {
      if (this.token) sessionStorage.setItem(CLAVE_SESION, JSON.stringify({ token: this.token, actividad: this.actividad }));
      else sessionStorage.removeItem(CLAVE_SESION);
    } catch {
      // almacenamiento bloqueado o lleno: la sesión sigue en memoria
    }
  }

  private renovar(): void {
    this.actividad = Date.now();
    this.guardar();
    this.programarInactividad();
  }

  /**
   * El navegador emite movimientos con el puntero quieto (al cargar, o si la página cambia debajo):
   * el primero solo fija la referencia y después cuenta únicamente si cambia la posición en pantalla.
   */
  private registrarMovimiento({ screenX: x, screenY: y }: PointerEvent): void {
    const previo = this.puntero;
    this.puntero = { x, y };
    if (previo && (previo.x !== x || previo.y !== y)) this.registrarActividad();
  }

  /** Mira la hora real: un equipo suspendido no ejecuta los temporizadores. */
  private cerrarSiInactiva(): boolean {
    if (!this.actual() || Date.now() - this.actividad < INACTIVIDAD_MS) return false;
    this.expirar();
    return true;
  }

  private escuchar(usuario: string): void {
    EVENTOS_ACTIVIDAD.forEach((e) => document.addEventListener(e, this.alActividad, { passive: true }));
    document.addEventListener('pointermove', this.alMover, { passive: true });
    document.addEventListener('visibilitychange', this.alVolver);
    if (typeof BroadcastChannel === 'undefined') return;
    this.canal = new BroadcastChannel(CLAVE_SESION);
    this.canal.onmessage = ({ data }) => {
      if (data?.salir !== usuario) return;
      this.usar(null);
      void this.router.navigateByUrl('/login');
    };
  }

  /** Programa el aviso y el cierre con lo que falta desde la última actividad. */
  private programarInactividad(): void {
    this.temporizadoresInactividad.forEach(clearTimeout);
    const falta = INACTIVIDAD_MS - Math.max(0, Date.now() - this.actividad);
    this.inactiva.set(falta <= AVISO_INACTIVIDAD_MS);
    this.temporizadoresInactividad = [
      setTimeout(() => this.inactiva.set(true), Math.max(0, falta - AVISO_INACTIVIDAD_MS)),
      setTimeout(() => this.expirar(), falta),
    ];
  }

  /** Quita temporizadores, eventos y avisos, sin tocar lo guardado. */
  private soltar(): void {
    [...this.temporizadores, ...this.temporizadoresInactividad].forEach(clearTimeout);
    this.temporizadores = [];
    this.temporizadoresInactividad = [];
    this.aviso.set(false);
    this.inactiva.set(false);
    this.puntero = null;
    this.canal?.close();
    this.canal = null;
    EVENTOS_ACTIVIDAD.forEach((e) => document.removeEventListener(e, this.alActividad));
    document.removeEventListener('pointermove', this.alMover);
    document.removeEventListener('visibilitychange', this.alVolver);
  }

  vencida(): boolean {
    const u = this.actual();
    return !!u && u.exp * 1000 <= Date.now();
  }

  /** Cierra la sesión y lleva al login, que devolverá a la pantalla actual. */
  expirar(motivo = ''): void {
    const volver = this.router.url;
    this.usar(null);
    this.porque.set(motivo);
    void this.router.navigate(['/login'], { queryParams: { volver } });
  }
}
