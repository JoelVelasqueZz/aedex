import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Canton } from '../../core/canton';
import { PROVINCIA } from '../../core/cantones';
import { fechaHora } from '../../core/fechas';
import { Parroquias } from '../../core/parroquias';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { NotaParroquia } from '../../ui/nota-parroquia';
import { ESTADOS, MOTIVOS, ReporteCiudadano, ReportesApi, ResumenReportes, TIPOS } from './reportes-api';

const numero = new Intl.NumberFormat('es-EC');
const reportes = (n: number) => `${numero.format(n)} ${n === 1 ? 'reporte' : 'reportes'}`;

/**
 * Los criaderos que avisa la ciudadanía, solo para consultar: se revisan en la app. Sin autor,
 * ubicación ni foto. Los anulados se ven como tales y no cuentan.
 */
@Component({
  selector: 'app-reportes',
  imports: [EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, NotaParroquia],
  template: `
    <div class="listado">
      <app-encabezado-pagina titulo="Reportes" sobretitulo="Criaderos que avisa la ciudadanía; se revisan en la app" [simulado]="haySimulados()" />

      @if (totales(); as t) {
        <p class="suave">{{ t }}</p>
      }

      <section class="filtros" aria-label="Filtros">
        <label class="solo-lectores" for="estado">Estado</label>
        <select #estado id="estado" (change)="filtrar(estado.value)">
          <option value="" [selected]="!elegido()">Todos los estados</option>
          @for (e of estados; track e[0]) {
            <option [value]="e[0]" [selected]="elegido() === e[0]">{{ e[1] }}</option>
          }
        </select>
      </section>
      <app-nota-parroquia texto="Los de ubicación aproximada no aparecen." />

      @if (datos() === 'cargando') {
        <app-esqueleto [lineas]="8" />
      } @else if (datos() === 'error') {
        <app-estado-error mensaje="No se pudieron cargar los reportes." (reintentar)="cargar()" />
      } @else {
        <section class="hoja" aria-label="Lista de reportes">
          @if (items().length) {
            <table>
              <caption class="solo-lectores">Reportes, del más reciente al más antiguo</caption>
              <thead>
                <tr>
                  <th scope="col">Fecha</th>
                  <th scope="col">Tipo</th>
                  <th scope="col">Cantón</th>
                  <th scope="col">Estado</th>
                  <th scope="col">Motivo</th>
                </tr>
              </thead>
              <tbody>
                @for (r of items(); track r.id) {
                  <tr [class.anulado]="r.estado === 'ANULADO'">
                    <td class="cuando">{{ fechaHora(r.creado_en) }}</td>
                    <td class="tipo">{{ tipos[r.tipo_criadero] }}</td>
                    <td data-campo="Cantón">{{ r.canton ?? 'Sin dato' }}</td>
                    <td class="estado">{{ nombres[r.estado] }}</td>
                    <td class="solo-ancho suave">{{ r.motivo ? motivos[r.motivo] : '—' }}</td>
                  </tr>
                }
              </tbody>
            </table>
            @if (siguiente()) {
              <p class="mas">
                <button type="button" [disabled]="trayendo()" (click)="verMas()">{{ trayendo() ? 'Cargando…' : 'Ver más' }}</button>
                @if (falloMas()) { <span class="aviso error" role="alert">No se pudieron cargar más.</span> }
              </p>
            }
          } @else {
            <app-estado-vacio titulo="Sin reportes con estos filtros" texto="Cambia el estado o el cantón para ver más." />
          }
        </section>
      }
    </div>
  `,
  styles: `
    /* Es el único filtro: en teléfono ocupa las dos columnas de la rejilla, o el texto no cabe */
    .filtros select { grid-column: 1 / -1; }
    .cuando { white-space: nowrap; }
    .tipo { color: var(--titulo); font-weight: 600; }
    .estado { font-weight: 600; }
    .anulado td, .anulado .tipo, .anulado .estado { color: var(--suave); font-weight: 400; }
    @media (max-width: 47.5em) {
      .tipo { grid-area: 1 / 1; }
      .estado { grid-area: 1 / 2; text-align: right; }
      .cuando { grid-area: 2 / 2; color: var(--suave); text-align: right; }
    }
    .mas { display: flex; flex-wrap: wrap; align-items: center; justify-content: center; gap: var(--espacio-3); padding-top: var(--espacio-3); }
  `,
})
export class Reportes {
  private readonly api = inject(ReportesApi);
  private readonly canton = inject(Canton);
  private readonly parroquia = inject(Parroquias).elegida;

  protected readonly tipos = TIPOS;
  protected readonly nombres = ESTADOS;
  protected readonly motivos = MOTIVOS;
  protected readonly estados = Object.entries(ESTADOS);
  protected readonly fechaHora = fechaHora;

  protected readonly elegido = signal('');
  protected readonly datos = signal<'cargando' | 'error' | 'ok'>('cargando');
  protected readonly items = signal<ReporteCiudadano[]>([]);
  protected readonly siguiente = signal<string | null>(null);
  protected readonly trayendo = signal(false);
  protected readonly falloMas = signal(false);
  private readonly resumen = signal<ResumenReportes | null>(null);
  private pedido = 0;

  /** Nombre del cantón de la barra; vacío con la provincia entera. */
  private readonly lugar = computed(() => (this.canton.actual().id === PROVINCIA ? '' : this.canton.actual().nombre));
  protected readonly haySimulados = computed(() => this.items().some((r) => r.simulado));
  protected readonly totales = computed(() => {
    const r = this.resumen();
    if (!r) return '';
    const lugar = this.lugar();
    return lugar
      ? `En ${lugar}: ${reportes(r.por_canton[lugar] ?? 0)}, sin contar los anulados.`
      : `En toda la provincia: ${reportes(r.total)}. Anulados por quien reportó, que no cuentan: ${numero.format(r.anulados)}.`;
  });

  constructor() {
    effect(() => {
      this.lugar();
      this.parroquia();
      untracked(() => void this.cargar());
    });
    // Sin los totales la lista sirve igual
    void this.api.resumen().then((r) => this.resumen.set(r), () => {});
  }

  private consulta() {
    return { estado: this.elegido(), canton: this.lugar(), parroquia: this.parroquia()?.codigo };
  }

  protected async cargar(): Promise<void> {
    const pedido = ++this.pedido;
    this.datos.set('cargando');
    this.falloMas.set(false);
    this.trayendo.set(false);
    try {
      const r = await this.api.listar(this.consulta());
      if (pedido !== this.pedido) return;
      this.items.set(r.items);
      this.siguiente.set(r.siguiente);
      this.datos.set('ok');
    } catch {
      if (pedido === this.pedido) this.datos.set('error');
    }
  }

  protected async verMas(): Promise<void> {
    const antes = this.siguiente();
    if (!antes || this.trayendo()) return;
    const pedido = this.pedido;
    this.trayendo.set(true);
    this.falloMas.set(false);
    try {
      const r = await this.api.listar({ ...this.consulta(), antes });
      if (pedido !== this.pedido) return;
      this.items.update((l) => [...l, ...r.items]);
      this.siguiente.set(r.siguiente);
    } catch {
      if (pedido === this.pedido) this.falloMas.set(true);
    } finally {
      if (pedido === this.pedido) this.trayendo.set(false);
    }
  }

  protected filtrar(estado: string): void {
    this.elegido.set(estado);
    void this.cargar();
  }
}
