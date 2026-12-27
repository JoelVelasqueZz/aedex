import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { AsignacionesApi } from '../../core/asignaciones-api';
import { Sesion } from '../../core/sesion';
import { ElegirParroquias } from '../../ui/elegir-parroquias';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Icono } from '../../ui/icono';
import { Paginacion } from '../../ui/paginacion';
import { PanelLateral } from '../../ui/panel-lateral';
import { SegundoFactorApi, mensajeSegundoFactor } from '../segundo-factor/api';
import { AltaUsuario } from './alta-usuario';
import { ROLES_PERSONAL, nombreRol, rolesPara } from './roles';
import { Cambio, FiltrosUsuarios, Rol, Usuario, UsuariosApi } from './usuarios-api';

const TAMANO = 25;
const ESPERA_BUSQUEDA_MS = 300;

/** Lista de cuentas: buscar, activar o desactivar y cambiar el rol. Las reglas las impone auth-service. */
@Component({
  selector: 'app-usuarios',
  imports: [AltaUsuario, ElegirParroquias, EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, Icono, Paginacion, PanelLateral],
  templateUrl: './usuarios.html',
  styleUrl: './usuarios.scss',
})
export class Usuarios {
  private readonly api = inject(UsuariosApi);
  private readonly dosPasos = inject(SegundoFactorApi);
  private readonly asignaciones = inject(AsignacionesApi);
  private readonly sesion = inject(Sesion);
  private readonly caja = viewChild<ElementRef<HTMLElement>>('caja');

  protected readonly roles = ROLES_PERSONAL;
  protected readonly nombreRol = nombreRol;
  protected readonly rolesPara = rolesPara;
  protected readonly tamano = TAMANO;
  protected readonly filtros = signal<FiltrosUsuarios>({ q: '', rol: '', activo: '' });
  protected readonly pagina = signal(1);
  protected readonly datos = signal<{ items: Usuario[]; total: number } | 'cargando' | 'error'>('cargando');
  protected readonly creando = signal(false);
  /** Lo que espera confirmación en su fila. */
  protected readonly pendiente = signal<{ usuario: Usuario; tipo: 'desactivar' | 'rol' | 'dospasos' } | null>(null);
  /** La verificación en dos pasos de la fila abierta, según el servidor. */
  protected readonly factor = signal<'cargando' | 'activa' | 'inactiva' | 'error'>('cargando');
  /** Restablecida, pero su sesión abierta no se pudo cortar. */
  protected readonly sinCortarFactor = signal<Usuario | null>(null);
  /** Cambio guardado cuya sesión no se pudo cortar. */
  protected readonly sinCortar = signal<{ usuario: Usuario; cambio: Cambio } | null>(null);
  protected readonly rolNuevo = signal<Rol>('TECNICO');
  /** Las parroquias que ya tiene guardadas quien va a pasar a técnico. */
  protected readonly guardadas = signal<string[] | 'cargando' | 'error'>('cargando');
  protected readonly parroquias = signal<string[]>([]);
  protected readonly ocupado = signal(false);
  protected readonly hecho = signal('');
  protected readonly error = signal('');
  private espera?: ReturnType<typeof setTimeout>;
  private pedido = 0;

  protected readonly items = computed(() => {
    const d = this.datos();
    return typeof d === 'string' ? [] : d.items;
  });
  protected readonly total = computed(() => {
    const d = this.datos();
    return typeof d === 'string' ? 0 : d.total;
  });

  constructor() {
    void this.cargar();
    effect(() => this.caja()?.nativeElement.focus());
    inject(DestroyRef).onDestroy(() => clearTimeout(this.espera));
  }

  protected esYo = (u: Usuario) => String(u.id) === this.sesion.usuario()?.id;


  protected async cargar(): Promise<void> {
    const pedido = ++this.pedido;
    this.pendiente.set(null);
    this.datos.set('cargando');
    try {
      const r = await this.api.listar(this.filtros(), this.pagina(), TAMANO);
      if (pedido === this.pedido) this.datos.set(r);
    } catch {
      if (pedido === this.pedido) this.datos.set('error');
    }
  }

  protected escribir(q: string): void {
    clearTimeout(this.espera);
    this.espera = setTimeout(() => this.filtrar({ q: q.trim() }), ESPERA_BUSQUEDA_MS);
  }

  protected filtrar(cambio: Partial<FiltrosUsuarios>): void {
    this.filtros.update((f) => ({ ...f, ...cambio }));
    this.pagina.set(1);
    this.hecho.set('');
    this.error.set('');
    void this.cargar();
  }

  protected ir(pagina: number): void {
    this.pagina.set(pagina);
    void this.cargar();
  }

  /** Solo las cuentas que pueden tenerla. */
  protected admiteDosPasos = (u: Usuario) => u.rol === 'SUPERVISOR' || u.rol === 'ADMIN';

  protected async verDosPasos(usuario: Usuario): Promise<void> {
    this.hecho.set('');
    this.error.set('');
    this.factor.set('cargando');
    this.pendiente.set({ usuario, tipo: 'dospasos' });
    try {
      const { activo } = await this.dosPasos.deUsuario(usuario.id);
      if (this.pendiente()?.usuario.id === usuario.id) this.factor.set(activo ? 'activa' : 'inactiva');
    } catch (e) {
      this.factor.set('error');
      this.error.set(mensajeSegundoFactor(e));
    }
  }

  protected async restablecer(usuario: Usuario): Promise<void> {
    this.hecho.set('');
    this.error.set('');
    this.ocupado.set(true);
    try {
      const r = await this.dosPasos.restablecer(usuario.id);
      this.pendiente.set(null);
      this.sinCortarFactor.set(r.sesion_cortada ? null : usuario);
      this.hecho.set(`La verificación en dos pasos de ${usuario.nombre} está restablecida.`);
    } catch (e) {
      this.error.set(mensajeSegundoFactor(e));
    } finally {
      this.ocupado.set(false);
    }
  }

  protected pedir(usuario: Usuario, tipo: 'desactivar' | 'rol'): void {
    this.hecho.set('');
    this.error.set('');
    this.pendiente.set({ usuario, tipo });
    if (tipo === 'rol') this.elegirRol(usuario, rolesPara(usuario)[0].valor);
  }

  protected elegirRol(usuario: Usuario, rol: Rol): void {
    this.rolNuevo.set(rol);
    if (rol === 'TECNICO') void this.traerParroquias(usuario.id);
  }

  private async traerParroquias(id: number): Promise<void> {
    this.guardadas.set('cargando');
    let suyas: string[] | 'error';
    try {
      suyas = (await this.asignaciones.listar()).find((a) => a.tecnico_id === id)?.parroquias ?? [];
    } catch {
      suyas = 'error';
    }
    if (this.pendiente()?.usuario.id !== id) return;
    this.parroquias.set(suyas === 'error' ? [] : suyas);
    this.guardadas.set(suyas);
  }

  /** Primero las parroquias: así las tiene desde que vuelve a entrar. Si fallan, el rol no se toca. */
  protected async cambiarRol(usuario: Usuario): Promise<void> {
    const [rol, antes, elegidas] = [this.rolNuevo(), this.guardadas(), this.parroquias()];
    let nuevas = false;
    if (rol === 'TECNICO' && Array.isArray(antes) && antes.join() !== elegidas.join()) {
      this.error.set('');
      this.ocupado.set(true);
      try {
        this.guardadas.set((await this.asignaciones.asignar(usuario.id, elegidas)).parroquias);
        nuevas = true;
      } catch {
        this.error.set('No se guardaron sus parroquias, así que su rol no ha cambiado. Vuelve a intentarlo.');
        return;
      } finally {
        this.ocupado.set(false);
      }
    }
    await this.aplicar(usuario, { rol });
    if (nuevas && this.error()) this.error.update((motivo) => `Sus parroquias están guardadas, pero su rol no ha cambiado. ${motivo}`);
  }

  protected async aplicar(usuario: Usuario, cambio: Cambio): Promise<void> {
    this.hecho.set('');
    this.error.set('');
    this.ocupado.set(true);
    try {
      const { sesion_cortada, ...nuevo } = await this.api.cambiar(usuario.id, cambio);
      this.datos.update((d) => (typeof d === 'string' ? d : { ...d, items: d.items.map((u) => (u.id === nuevo.id ? nuevo : u)) }));
      this.pendiente.set(null);
      this.sinCortar.set(sesion_cortada === false ? { usuario: nuevo, cambio } : null);
      this.hecho.set(
        'rol' in cambio
          ? `${nuevo.nombre} ahora tiene el rol ${nombreRol(nuevo.rol)}.`
          : nuevo.activo
            ? `${nuevo.nombre} ya puede entrar.`
            : `${nuevo.nombre} ya no puede entrar.`,
      );
    } catch (e) {
      const motivo = (e as HttpErrorResponse).error?.detail;
      const rechazo = [400, 403, 404, 409].includes((e as HttpErrorResponse).status);
      this.error.set(rechazo && typeof motivo === 'string' && motivo ? `${motivo}.` : 'No se pudo guardar el cambio. Vuelve a intentarlo.');
    } finally {
      this.ocupado.set(false);
    }
  }
}
