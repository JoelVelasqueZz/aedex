import { Component, DestroyRef, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { ContadorAlertas } from '../../core/alertas';
import { Alerta, AlertasApi, Pagina, Trampa } from '../../core/alertas-api';
import { fechaHora, hace } from '../../core/fechas';
import { FlujoAlertas } from '../../core/flujo-alertas';
import { SEVERIDADES, SeveridadAlerta } from '../../core/preferencias';
import { ChipSeveridad } from '../../ui/chip-severidad';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Paginacion } from '../../ui/paginacion';
import { PanelLateral } from '../../ui/panel-lateral';
import { FILTROS_VACIOS, FiltrosAlertas, REGLAS, cumple, motivo } from './filtrar';

const TAMANO = 20;
/** Máximo que la API da por petición, y cuántas se revisan para filtrar en el navegador. */
const LOTE = 100;
const TOPE_LOCAL = 1000;
const EN_PARALELO = 3;
const NOMBRES: Record<SeveridadAlerta, string> = { CRITICA: 'Crítica', ALTA: 'Alta', MEDIA: 'Media', BAJA: 'Baja' };

interface Base {
  /** `local`: `items` es todo lo revisado y aquí se filtra y pagina. */
  modo: 'servidor' | 'local';
  items: Alerta[];
  total: number;
}

const porCreacion = (a: Alerta, b: Alerta) => b.creada_en.localeCompare(a.creada_en) || b.id.localeCompare(a.id);
const sinRepetir = (lista: Alerta[]) => [...new Map(lista.map((a) => [a.id, a])).values()];

@Component({
  selector: 'app-alertas',
  imports: [ChipSeveridad, EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, Paginacion, PanelLateral],
  templateUrl: './alertas.html',
  host: { '(window:online)': 'enLinea.set(true)', '(window:offline)': 'enLinea.set(false)' },
  styleUrl: './alertas.scss',
})
export class Alertas {
  private readonly api = inject(AlertasApi);
  private readonly router = inject(Router);
  private readonly contador = inject(ContadorAlertas);
  protected readonly flujo = inject(FlujoAlertas);
  protected readonly enLinea = signal(navigator.onLine);
  /** El rótulo del encabezado: sin red el flujo tarda hasta un minuto en notarlo. */
  protected readonly conexion = computed(() => {
    const estado = this.flujo.estado();
    if (!this.enLinea() || estado === 'cerrado') return { forma: 'sin-conexion', nombre: 'Sin conexión' };
    if (estado === 'abierto') return { forma: 'vivo', nombre: 'En vivo' };
    return { forma: 'reconectando', nombre: estado === 'conectando' ? 'Conectando' : 'Reconectando' };
  });

  protected readonly severidades = SEVERIDADES.map((id) => ({ id, nombre: NOMBRES[id] }));
  protected readonly reglas = Object.entries(REGLAS);
  protected readonly nombreRegla = REGLAS;
  protected readonly fechaHora = fechaHora;
  protected readonly hace = hace;
  protected readonly tamano = TAMANO;

  protected readonly filtros = signal<FiltrosAlertas>(FILTROS_VACIOS);
  protected readonly pagina = signal(1);
  private readonly base = signal<Base | 'cargando' | 'error'>('cargando');
  protected readonly zonas = signal<{ id: string; nombre: string }[]>([]);
  private readonly umbrales = signal<{ media: number; alta: number } | null>(null);
  private readonly trampas = signal<Trampa[] | 'error' | null>(null);
  protected readonly nuevas = signal<ReadonlySet<string>>(new Set());
  protected readonly detalle = signal<Alerta | null>(null);
  private pedido = 0;

  protected readonly estado = computed(() => {
    const b = this.base();
    return typeof b === 'string' ? b : 'ok';
  });
  protected readonly local = computed(() => {
    const b = this.base();
    return typeof b !== 'string' && b.modo === 'local';
  });
  private readonly filtradas = computed(() => {
    const b = this.base();
    if (typeof b === 'string') return [];
    return b.modo === 'local' ? b.items.filter((a) => cumple(a, this.filtros())) : b.items;
  });
  protected readonly total = computed(() => {
    const b = this.base();
    return typeof b !== 'string' && b.modo === 'servidor' ? b.total : this.filtradas().length;
  });
  protected readonly visibles = computed(() =>
    this.local() ? this.filtradas().slice((this.pagina() - 1) * TAMANO, this.pagina() * TAMANO) : this.filtradas(),
  );
  protected readonly motivo = computed(() => {
    const a = this.detalle();
    return a ? motivo(a, this.umbrales()) : '';
  });
  /** Dónde está lo que originó la alerta: su trampa o, en las de zona, el centro de las de la zona. */
  protected readonly lugar = computed(() => {
    const [a, trampas] = [this.detalle(), this.trampas()];
    if (!a || !Array.isArray(trampas)) return null;
    const propia = a.objeto_id ? trampas.find((t) => t.objeto_id === a.objeto_id) : undefined;
    const lista = propia ? [propia] : a.objeto_id ? [] : trampas.filter((t) => t.zona_id === a.zona_id);
    if (!lista.length) return null;
    const media = (i: 0 | 1) => Number((lista.reduce((s, t) => s + t.ubicacion.coordinates[i], 0) / lista.length).toFixed(6));
    return { lat: media(1), lng: media(0), etiqueta: propia ? (propia.nombre ?? 'Ovitrampa') : this.zona(a.zona_id) };
  });
  protected readonly sinTrampas = computed(() => this.trampas() === 'error');

  constructor() {
    const baja = this.flujo.alRecibir((a) => this.llega(a));
    inject(DestroyRef).onDestroy(baja);
    let reconexiones = this.flujo.reconexiones();
    effect(() => {
      const n = this.flujo.reconexiones();
      if (n === reconexiones) return;
      reconexiones = n;
      untracked(() => void this.cargar(true));
    });
    effect(() => {
      const a = this.contador.porAbrir();
      if (!a) return;
      untracked(() => {
        this.abrir(a);
        this.contador.porAbrir.set(null);
      });
    });
    void this.cargar();
    void this.api.zonas().then((z) => this.zonas.set(z), () => {});
    void this.api.umbrales().then((u) => this.umbrales.set(u), () => {});
  }

  protected zona(id: string): string {
    return this.zonas().find((z) => z.id === id)?.nombre ?? id;
  }

  /** `callado` recarga sin esqueleto, para no parpadear al recuperar la conexión. */
  protected async cargar(callado = false): Promise<void> {
    const pedido = ++this.pedido;
    if (!callado) this.base.set('cargando');
    try {
      const base = await this.consultar(this.filtros(), this.pagina());
      if (pedido === this.pedido) this.base.set(base);
    } catch {
      if (pedido === this.pedido && !callado) this.base.set('error');
    }
  }

  private async consultar(f: FiltrosAlertas, pagina: number): Promise<Base> {
    const zona_id = f.zona || undefined;
    const varias = f.severidades.length > 1 && f.severidades.length < SEVERIDADES.length;
    const severidad = f.severidades.length === 1 ? f.severidades[0] : undefined;
    if (f.regla || f.desde || f.hasta) {
      const r = await this.primeras({ severidad, zona_id }, TOPE_LOCAL);
      return { modo: 'local', items: r.items, total: r.total };
    }
    if (!varias) {
      const r = await this.api.listar({ severidad, zona_id, pagina, tamano: TAMANO });
      return { modo: 'servidor', items: r.items, total: r.total };
    }
    // La API admite una severidad por petición: se piden las primeras de cada una y se mezclan
    const hasta = pagina * TAMANO;
    const partes = await Promise.all(f.severidades.map((s) => this.primeras({ severidad: s, zona_id }, hasta)));
    const items = partes.flatMap((p) => p.items).sort(porCreacion).slice(hasta - TAMANO, hasta);
    return { modo: 'servidor', items, total: partes.reduce((s, p) => s + p.total, 0) };
  }

  /** Las `n` más recientes (o todas las que haya), de 100 en 100. */
  private async primeras(consulta: { severidad?: SeveridadAlerta; zona_id?: string }, n: number): Promise<Pagina> {
    const primera = await this.api.listar({ ...consulta, tamano: LOTE });
    const paginas = Math.ceil(Math.min(n, primera.total) / LOTE);
    const items = [...primera.items];
    for (let desde = 2; desde <= paginas; desde += EN_PARALELO) {
      const lote = Array.from({ length: Math.min(EN_PARALELO, paginas - desde + 1) }, (_, i) =>
        this.api.listar({ ...consulta, pagina: desde + i, tamano: LOTE }),
      );
      items.push(...(await Promise.all(lote)).flatMap((p) => p.items));
    }
    return { items: sinRepetir(items), total: primera.total };
  }

  private llega(a: Alerta): void {
    const b = this.base();
    if (typeof b === 'string' || !cumple(a, this.filtros()) || b.items.some((x) => x.id === a.id)) return;
    this.nuevas.update((s) => new Set(s).add(a.id));
    const items = b.modo === 'local' ? [a, ...b.items].slice(0, TOPE_LOCAL) : this.pagina() === 1 ? [a, ...b.items].slice(0, TAMANO) : b.items;
    this.base.set({ ...b, items, total: b.total + 1 });
  }

  protected filtrar(cambio: Partial<FiltrosAlertas>): void {
    this.filtros.update((f) => ({ ...f, ...cambio }));
    this.pagina.set(1);
    void this.cargar();
  }

  protected alternar(s: SeveridadAlerta): void {
    const actuales = this.filtros().severidades;
    this.filtrar({ severidades: SEVERIDADES.filter((x) => (x === s ? !actuales.includes(x) : actuales.includes(x))) });
  }

  protected limpiar(): void {
    this.filtrar(FILTROS_VACIOS);
  }

  protected ir(pagina: number): void {
    this.pagina.set(pagina);
    if (!this.local()) void this.cargar();
  }

  protected abrir(a: Alerta): void {
    this.detalle.set(a);
    if (!Array.isArray(this.trampas())) {
      this.trampas.set(null);
      void this.api.trampas().then(
        (t) => this.trampas.set(t),
        () => this.trampas.set('error'),
      );
    }
  }

  protected verEnMapa(): void {
    const lugar = this.lugar();
    if (lugar) void this.router.navigate(['/mapa'], { queryParams: lugar });
  }
}
