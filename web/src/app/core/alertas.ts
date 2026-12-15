import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Alerta, AlertasApi } from './alertas-api';
import { FlujoAlertas } from './flujo-alertas';
import { Preferencias, SeveridadAlerta } from './preferencias';
import { Sonido } from './sonido';

/** Las que cuenta la pestaña; Ajustes puede ocultar alguna. */
const URGENTES: SeveridadAlerta[] = ['CRITICA', 'ALTA'];

/**
 * Número de la pestaña «Alertas» y aviso de las que llegan. Las alertas no tienen estado de
 * lectura: se cuentan las urgentes. Se recuenta cuando el flujo trae una, no por sondeo.
 */
@Injectable({ providedIn: 'root' })
export class ContadorAlertas {
  private readonly api = inject(AlertasApi);
  private readonly preferencias = inject(Preferencias);
  private readonly sonido = inject(Sonido);
  private readonly flujo = inject(FlujoAlertas);
  private readonly cuenta = signal<number | null>(null);
  private readonly nueva = signal<Alerta | null>(null);
  private readonly visibles = computed(() => URGENTES.filter((s) => this.preferencias.valor().severidades.includes(s)));
  private pedido = 0;

  readonly total = this.cuenta.asReadonly();
  /** La última llegada en vivo, para el aviso en pantalla. */
  readonly ultima = this.nueva.asReadonly();
  /** La que se pidió ver desde el aviso; la pantalla de Alertas la abre. */
  readonly porAbrir = signal<Alerta | null>(null);

  constructor() {
    this.flujo.alRecibir((a) => {
      if (!this.preferencias.valor().severidades.includes(a.severidad)) return;
      this.nueva.set(a);
      this.sonido.tocar();
      if (URGENTES.includes(a.severidad)) void this.actualizar();
    });
    let vistas = this.flujo.reconexiones();
    effect(() => {
      const n = this.flujo.reconexiones();
      if (n === vistas) return;
      vistas = n;
      untracked(() => void this.actualizar());
    });
  }

  async actualizar(): Promise<void> {
    const pedido = ++this.pedido;
    const severidades = this.visibles();
    try {
      const paginas = await Promise.all(severidades.map((severidad) => this.api.listar({ severidad, tamano: 1 })));
      if (pedido !== this.pedido) return;
      this.cuenta.set(severidades.length ? paginas.reduce((suma, p) => suma + p.total, 0) : null);
    } catch {
      if (pedido === this.pedido) this.cuenta.set(null);
    }
  }

  descartarAviso(): void {
    this.nueva.set(null);
  }

  olvidar(): void {
    this.pedido++;
    this.cuenta.set(null);
    this.nueva.set(null);
    this.porAbrir.set(null);
  }
}
