import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Alerta, AlertasApi } from './alertas-api';
import { FlujoAlertas } from './flujo-alertas';
import { Preferencias, SeveridadAlerta } from './preferencias';
import { Sonido } from './sonido';

/** Las que cuenta la pestaña; Ajustes puede ocultar alguna. */
const URGENTES: SeveridadAlerta[] = ['CRITICA', 'ALTA'];
const SEMANA = 7 * 86_400_000;
const LOTE = 100;
/** Las mismas que revisa la pantalla de Alertas por severidad. */
const TOPE = 1000;

/** Lo que se considera «de los últimos 7 días», igual en el contador y en la pantalla de Alertas. */
export const esDeLaSemana = (a: Alerta, ahora: number) => ahora - Date.parse(a.ocurrida_en) < SEMANA;

/**
 * Número de la pestaña «Alertas» y aviso de las que llegan. Las alertas no tienen estado de
 * lectura: se cuentan las urgentes de los últimos 7 días, las mismas que abren esa pantalla. Se recuenta cuando el flujo trae una, no por sondeo.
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
      const cuentas = await Promise.all(severidades.map((s) => this.deLaSemana(s)));
      if (pedido !== this.pedido) return;
      this.cuenta.set(severidades.length ? cuentas.reduce((suma, n) => suma + n, 0) : null);
    } catch {
      if (pedido === this.pedido) this.cuenta.set(null);
    }
  }

  /** La API no filtra por fecha y ordena por creación: se avanza hasta las creadas hace más de una semana. */
  private async deLaSemana(severidad: SeveridadAlerta): Promise<number> {
    const ahora = Date.now();
    let n = 0;
    for (let pagina = 1; pagina <= TOPE / LOTE; pagina++) {
      const { items } = await this.api.listar({ severidad, pagina, tamano: LOTE });
      n += items.filter((a) => esDeLaSemana(a, ahora)).length;
      const ultima = items.at(-1);
      if (!ultima || items.length < LOTE || ahora - Date.parse(ultima.creada_en) >= SEMANA) break;
    }
    return n;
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
