import { Injectable, computed, inject, signal } from '@angular/core';
import { AlertasApi } from './alertas-api';
import { Preferencias, SeveridadAlerta } from './preferencias';
import { Sonido } from './sonido';

/** Las que cuenta la pestaña; Ajustes puede ocultar alguna. */
const URGENTES: SeveridadAlerta[] = ['CRITICA', 'ALTA'];

/** Número de la pestaña «Alertas». Las alertas no tienen estado de lectura: se cuentan las urgentes. */
@Injectable({ providedIn: 'root' })
export class ContadorAlertas {
  private readonly api = inject(AlertasApi);
  private readonly preferencias = inject(Preferencias);
  private readonly sonido = inject(Sonido);
  private readonly cuenta = signal<number | null>(null);
  private readonly visibles = computed(() => URGENTES.filter((s) => this.preferencias.valor().severidades.includes(s)));
  private anterior: number | null = null;
  private pedido = 0;

  readonly total = this.cuenta.asReadonly();

  async actualizar(): Promise<void> {
    const pedido = ++this.pedido;
    const severidades = this.visibles();
    try {
      const paginas = await Promise.all(severidades.map((s) => this.api.listar(s, 1)));
      if (pedido !== this.pedido) return;
      const total = paginas.reduce((suma, p) => suma + p.total, 0);
      this.cuenta.set(severidades.length ? total : null);
      if (this.anterior !== null && total > this.anterior) this.sonido.tocar();
      this.anterior = total;
    } catch {
      if (pedido === this.pedido) this.cuenta.set(null);
    }
  }

  olvidar(): void {
    this.pedido++;
    this.anterior = null;
    this.cuenta.set(null);
  }
}
