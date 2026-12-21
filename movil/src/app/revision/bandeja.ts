import { Injectable, inject, signal } from '@angular/core';
import { codigoError, mensajeError } from '../core/mensajes';
import { ApiRevision } from './api-revision';
import { Filtros, ReporteRevision } from './revision';

/** La bandeja en memoria: la lista que se ve y el reporte abierto, para que el detalle no tenga que pedirlo otra vez. */
@Injectable({ providedIn: 'root' })
export class Bandeja {
  private readonly api = inject(ApiRevision);

  readonly items = signal<ReporteRevision[]>([]);
  readonly siguiente = signal<string | null>(null);
  readonly cargando = signal(true);
  readonly cargandoMas = signal(false);
  readonly error = signal('');
  readonly filtros = signal<Filtros>({ estado: 'RECIBIDO' });
  /** El reporte abierto en el detalle. */
  readonly abierto = signal<ReporteRevision | null>(null);
  /** Ya se aplicó el estado inicial elegido en Más. */
  iniciada = false;
  private turno = 0;

  async cargar(filtros: Filtros = this.filtros()): Promise<void> {
    const turno = ++this.turno;
    this.filtros.set(filtros);
    this.error.set('');
    this.cargando.set(true);
    try {
      const pagina = await this.api.bandeja({ ...filtros, antes: null });
      if (turno !== this.turno) return;
      this.items.set(pagina.items);
      this.siguiente.set(pagina.siguiente);
    } catch (e) {
      if (turno === this.turno) this.error.set(`${mensajeError(e)} (${codigoError(e)})`);
    } finally {
      if (turno === this.turno) this.cargando.set(false);
    }
  }

  async cargarMas(): Promise<void> {
    const antes = this.siguiente();
    if (!antes || this.cargandoMas()) return;
    this.cargandoMas.set(true);
    try {
      const pagina = await this.api.bandeja({ ...this.filtros(), antes });
      const vistos = new Set(this.items().map((r) => r.id));
      this.items.update((l) => [...l, ...pagina.items.filter((r) => !vistos.has(r.id))]);
      this.siguiente.set(pagina.siguiente);
    } catch (e) {
      this.error.set(`${mensajeError(e)} (${codigoError(e)})`);
    } finally {
      this.cargandoMas.set(false);
    }
  }

  /** Pone al día un reporte que cambió (por esta persona o por otra). Si ya no cumple el filtro, sale de la lista. */
  actualizar(r: ReporteRevision): void {
    const { estado } = this.filtros();
    this.items.update((l) => (estado && r.estado !== estado ? l.filter((x) => x.id !== r.id) : l.map((x) => (x.id === r.id ? r : x))));
    if (this.abierto()?.id === r.id) this.abierto.set(r);
  }
}
