import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AsignacionesApi } from '../../core/asignaciones-api';
import { Canton } from '../../core/canton';
import { PROVINCIA } from '../../core/cantones';
import { Parroquias } from '../../core/parroquias';
import { ElegirParroquias } from '../../ui/elegir-parroquias';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { PanelLateral } from '../../ui/panel-lateral';
import { OvitrampasApi } from '../ovitrampas/ovitrampas-api';
import { Persona, UsuariosApi } from '../usuarios/usuarios-api';

/** Qué parroquias tiene cada técnico y cuántas ovitrampas instaló. Al abrir uno se cambian sus parroquias. */
@Component({
  selector: 'app-tecnicos',
  imports: [ElegirParroquias, EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, PanelLateral, RouterLink],
  template: `
    <div class="listado">
      <app-encabezado-pagina titulo="Técnicos" sobretitulo="Sus parroquias y las ovitrampas que instalaron" />
      @if (hecho()) {
        <p class="aviso ok" role="status">{{ hecho() }}</p>
      }
      @if (tecnicos() === 'cargando') {
        <app-esqueleto [lineas]="8" />
      } @else if (tecnicos() === 'error') {
        <app-estado-error mensaje="No se pudieron cargar los técnicos." (reintentar)="cargar()" />
      } @else {
        <section class="hoja" aria-label="Lista de técnicos">
          @if (filas().length) {
            <table>
              <caption class="solo-lectores">Técnicos activos, por nombre</caption>
              <thead>
                <tr><th scope="col">Técnico</th><th scope="col">Parroquias</th><th scope="col" class="numerica">Ovitrampas instaladas</th></tr>
              </thead>
              <tbody>
                @for (t of filas(); track t.id) {
                  <tr data-abre [class.elegida]="elegido()?.id === t.id" (click)="abrir(t)">
                    <td><button type="button" class="abrir" (click)="$event.stopPropagation(); abrir(t)">{{ t.nombre }}</button></td>
                    <td class="parroquias" [class.suave]="!t.parroquias">{{ t.parroquias || 'Sin asignar: ve todas' }}</td>
                    <td class="numerica">
                      @if (t.instaladas) {
                        <a routerLink="/ovitrampas" [queryParams]="{ tecnico: t.id }" [attr.aria-label]="'Ver las ' + t.instaladas + ' que instaló ' + t.nombre" (click)="$event.stopPropagation(); enTodaLaProvincia()">{{ t.instaladas }}</a>
                      } @else {
                        <span class="suave">{{ t.instaladas ?? '—' }}</span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          } @else {
            <app-estado-vacio titulo="Todavía no hay técnicos" texto="Las cuentas de técnico se crean en Usuarios." />
          }
        </section>
      }
    </div>

    @if (elegido(); as t) {
      <app-panel-lateral [titulo]="t.nombre" (cerrar)="elegido.set(null)">
        <p class="suave">La app le muestra primero las ovitrampas de estas parroquias. Puede ver las demás y escanear cualquier QR.</p>
        <app-elegir-parroquias [(seleccion)]="seleccion" />
        @if (error()) {
          <p class="aviso error" role="alert">{{ error() }}</p>
        }
        <div class="acciones">
          <button type="button" class="principal" [disabled]="ocupado()" (click)="guardar(t)">{{ ocupado() ? 'Guardando…' : 'Guardar parroquias' }}</button>
          <button type="button" [disabled]="ocupado()" (click)="elegido.set(null)">Cancelar</button>
        </div>
      </app-panel-lateral>
    }
  `,
  styles: `
    p { margin: 0; }
    td.numerica { font-variant-numeric: tabular-nums; }
    .acciones { position: sticky; bottom: calc(-1 * var(--espacio-5)); display: flex; gap: var(--espacio-2); margin: 0 calc(-1 * var(--espacio-5)) calc(-1 * var(--espacio-5)); padding: var(--espacio-3) var(--espacio-5); border-top: 1px solid var(--borde); background: var(--superficie); }
    @media (max-width: 47.5em) {
      .parroquias { grid-column: 1 / -1; grid-row: 2; }
      td.numerica::after { content: ' instaladas'; color: var(--suave); }
    }
  `,
})
export class Tecnicos {
  private readonly usuarios = inject(UsuariosApi);
  private readonly asignaciones = inject(AsignacionesApi);
  private readonly ovitrampas = inject(OvitrampasApi);
  private readonly parroquias = inject(Parroquias);
  private readonly canton = inject(Canton);

  protected readonly tecnicos = signal<Persona[] | 'cargando' | 'error'>('cargando');
  private readonly suyas = signal<ReadonlyMap<number, string[]>>(new Map());
  /** null: no se pudo saber. */
  private readonly instaladas = signal<ReadonlyMap<number, number> | null>(null);
  protected readonly elegido = signal<Persona | null>(null);
  protected readonly seleccion = signal<string[]>([]);
  protected readonly ocupado = signal(false);
  protected readonly hecho = signal('');
  protected readonly error = signal('');

  private readonly etiquetas = computed(() => new Map(this.parroquias.lista().flatMap((p) => [p, ...p.urbanas]).map((p) => [p.codigo, p.etiqueta])));
  protected readonly filas = computed(() => {
    const t = this.tecnicos();
    return typeof t === 'string' ? [] : t.map((p) => ({
      ...p,
      parroquias: (this.suyas().get(p.id) ?? []).map((c) => this.etiquetas().get(c) ?? c).join(', '),
      instaladas: this.instaladas() && (this.instaladas()!.get(p.id) ?? 0),
    }));
  });

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.tecnicos.set('cargando');
    void this.contar().catch(() => {});
    try {
      const [tecnicos, asignaciones] = await Promise.all([this.usuarios.tecnicos(), this.asignaciones.listar(), this.parroquias.cargar()]);
      this.suyas.set(new Map(asignaciones.map((a) => [a.tecnico_id, a.parroquias])));
      this.tecnicos.set(tecnicos);
    } catch {
      this.tecnicos.set('error');
    }
  }

  private async contar(): Promise<void> {
    const cuentas = new Map<number, number>();
    for (const { usuario_id } of await this.ovitrampas.instalaciones()) cuentas.set(usuario_id, (cuentas.get(usuario_id) ?? 0) + 1);
    this.instaladas.set(cuentas);
  }

  protected abrir({ id, nombre }: Persona): void {
    this.hecho.set('');
    this.error.set('');
    this.seleccion.set(this.suyas().get(id) ?? []);
    this.elegido.set({ id, nombre });
  }

  /** Sus instalaciones pueden estar en otro cantón que el de la barra. */
  protected enTodaLaProvincia(): void {
    this.canton.elegir(PROVINCIA);
  }

  protected async guardar({ id, nombre }: Persona): Promise<void> {
    this.error.set('');
    this.ocupado.set(true);
    try {
      const { parroquias } = await this.asignaciones.asignar(id, this.seleccion());
      this.suyas.update((s) => new Map(s).set(id, parroquias));
      this.elegido.set(null);
      this.hecho.set(`Guardado: ${nombre} ${parroquias.length ? `tiene ${parroquias.length} ${parroquias.length === 1 ? 'parroquia' : 'parroquias'}` : 'queda sin parroquias asignadas'}.`);
    } catch {
      this.error.set('No se pudieron guardar las parroquias. Vuelve a intentarlo.');
    } finally {
      this.ocupado.set(false);
    }
  }
}
