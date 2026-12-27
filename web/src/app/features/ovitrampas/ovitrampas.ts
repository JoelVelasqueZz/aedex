import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Canton } from '../../core/canton';
import { PROVINCIA, delCanton } from '../../core/cantones';
import { descargarArchivo } from '../../core/csv';
import { dia } from '../../core/fechas';
import { Parroquias } from '../../core/parroquias';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Icono } from '../../ui/icono';
import { NotaParroquia } from '../../ui/nota-parroquia';
import { Paginacion } from '../../ui/paginacion';
import { UsuariosApi } from '../usuarios/usuarios-api';
import { ESTADOS } from './estados';
import { FichaOvitrampa } from './ficha-ovitrampa';
import { GenerarLote, archivoLote } from './generar-lote';
import { Estado, Lote, Ovitrampa, OvitrampasApi, Zona } from './ovitrampas-api';

const TAMANO = 20;
const SIN_FILTROS = { estado: '', lote: '', codigo: '', tecnico: '' };
const orden = new Intl.Collator('es', { numeric: true });

/** Alta por lotes de QR y seguimiento de las ovitrampas: sin instalar, instaladas y retiradas. */
@Component({
  selector: 'app-ovitrampas',
  imports: [EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, FichaOvitrampa, GenerarLote, Icono, NotaParroquia, Paginacion],
  templateUrl: './ovitrampas.html',
  styleUrl: './ovitrampas.scss',
})
export class Ovitrampas {
  private readonly api = inject(OvitrampasApi);
  private readonly usuarios = inject(UsuariosApi);
  protected readonly canton = inject(Canton).actual;
  protected readonly parroquias = inject(Parroquias);
  protected readonly simulado = inject(Simulado);

  protected readonly estados = Object.entries(ESTADOS) as [Estado, (typeof ESTADOS)[Estado]][];
  protected readonly nombreEstado = ESTADOS;
  protected readonly dia = dia;
  protected readonly tamano = TAMANO;

  protected readonly datos = signal<Ovitrampa[] | 'cargando' | 'error'>('cargando');
  protected readonly lotes = signal<Lote[]>([]);
  private readonly zonas = signal<Map<string, Zona>>(new Map());
  /** Quién instaló cada una, por ovitrampa, y sus nombres. */
  private readonly instaladores = signal<ReadonlyMap<string, number>>(new Map());
  private readonly nombres = signal<ReadonlyMap<number, string>>(new Map());
  /** Desde Técnicos se llega con el suyo ya puesto. */
  protected readonly filtros = signal({ ...SIN_FILTROS, tecnico: inject(ActivatedRoute).snapshot.queryParamMap.get('tecnico') ?? '' });
  private readonly pagina = signal(1);
  private readonly elegida = signal<string | null>(null);
  protected readonly generando = signal(false);
  protected readonly bajando = signal(false);
  protected readonly errorPdf = signal('');
  private turno = 0;

  protected readonly enProvincia = computed(() => this.canton().id === PROVINCIA);
  private readonly todas = computed(() => {
    const d = this.datos();
    return typeof d === 'string' ? [] : d;
  });
  /** Las del cantón de la barra. Las que no tienen lugar solo se ven en toda la provincia. */
  private readonly delLugar = computed(() => {
    if (this.enProvincia()) return this.todas();
    if (this.parroquias.elegida()) {
      const suyas = new Set(this.parroquias.trampas()?.map((t) => t.objeto_id));
      return this.todas().filter((t) => suyas.has(t.id));
    }
    return this.todas().filter((t) => {
      const zona = t.zona_id && this.zonas().get(t.zona_id);
      return !!zona && !!zona.parroquia && delCanton(this.canton(), zona.parroquia);
    });
  });
  protected readonly sinLugar = computed(() => this.todas().filter((t) => !t.zona_id).length);
  protected readonly totales = computed(() =>
    this.estados.map(([estado, { varias }]) => ({ estado, varias, n: this.delLugar().filter((t) => t.estado === estado).length })),
  );
  protected readonly hayAlguna = computed(() => this.totales().some((t) => t.n));
  protected readonly hayFiltros = computed(() => Object.values(this.filtros()).some(Boolean));
  protected readonly filtradas = computed(() => {
    const { estado, lote, codigo, tecnico } = this.filtros();
    const buscado = codigo.trim().toLowerCase();
    return this.delLugar()
      .filter((t) => (!estado || t.estado === estado) && (!lote || t.lote_qr_id === lote)
        && (!tecnico || String(this.instaladores().get(t.id)) === tecnico) && t.nombre.toLowerCase().includes(buscado))
      .sort((a, b) => orden.compare(a.nombre, b.nombre));
  });
  protected readonly tecnicos = computed(() =>
    [...new Set(this.instaladores().values())].map((id) => ({ id: String(id), nombre: this.nombre(id) })).sort((a, b) => orden.compare(a.nombre, b.nombre)),
  );
  /** Si el listado se acortó, la página elegida puede ya no existir. */
  protected readonly paginaActual = computed(() => Math.min(this.pagina(), Math.max(1, Math.ceil(this.filtradas().length / TAMANO))));
  protected readonly visibles = computed(() => this.filtradas().slice((this.paginaActual() - 1) * TAMANO, this.paginaActual() * TAMANO));
  protected readonly detalle = computed(() => this.todas().find((t) => t.id === this.elegida()));

  constructor() {
    void this.cargar();
    void this.api.zonas().then((z) => this.zonas.set(new Map(z.map((x) => [x.id, x]))), () => {});
  }

  protected readonly zona = (id: string | null) => (id ? quitarSufijoSimulado(this.zonas().get(id)?.nombre ?? '—') : '—');
  private readonly nombre = (id: number) => this.nombres().get(id) ?? `Usuario ${id}`;
  protected instalador(t: Ovitrampa): string {
    const id = this.instaladores().get(t.id);
    return id === undefined ? '' : this.nombre(id);
  }
  protected lote(id: string | null): Lote | undefined {
    return this.lotes().find((l) => l.id === id);
  }

  /** Al refrescar se deja la tabla a la vista: solo la primera carga muestra el esqueleto. */
  protected async cargar(): Promise<void> {
    const turno = ++this.turno;
    if (typeof this.datos() === 'string') this.datos.set('cargando');
    // Sin los lotes la página sirve igual: solo falta su filtro
    void this.api.lotes().then((l) => turno === this.turno && this.lotes.set(l), () => {});
    void this.traerInstaladores(turno).catch(() => {});
    try {
      const lista = await this.api.listar();
      if (turno === this.turno) this.datos.set(lista);
    } catch {
      if (turno === this.turno) this.datos.set('error');
    }
  }

  /** Llega aparte: sin esto la lista se ve igual, solo falta el nombre y su filtro. */
  private async traerInstaladores(turno: number): Promise<void> {
    const lista = await this.api.instalaciones();
    if (turno !== this.turno) return;
    this.instaladores.set(new Map(lista.map((i) => [i.objeto_id, i.usuario_id])));
    const ids = [...new Set(lista.map((i) => i.usuario_id))];
    if (ids.length) this.nombres.set(new Map((await this.usuarios.nombres(ids)).map((u) => [u.id, u.nombre])));
  }

  protected filtrar(cambio: Partial<typeof SIN_FILTROS>): void {
    this.filtros.update((f) => ({ ...f, ...cambio }));
    this.errorPdf.set('');
    this.pagina.set(1);
  }

  /** Sin nota, el lote se reconoce por su fecha: el identificador no le dice nada a nadie. */
  protected nombreLote(id: string | null): string {
    const l = this.lote(id);
    return l ? l.nota || `Del ${dia(l.creado_en)}` : id ? 'Sin nombre' : '—';
  }

  /** Pulsar otra vez el mismo estado vuelve a mostrarlas todas. */
  protected alternarEstado(estado: Estado): void {
    this.filtrar({ estado: this.filtros().estado === estado ? '' : estado });
  }

  protected limpiar(): void {
    this.filtrar(SIN_FILTROS);
  }

  protected ir(pagina: number): void {
    this.pagina.set(pagina);
  }

  protected abrir(t: Ovitrampa): void {
    this.generando.set(false);
    this.elegida.set(t.id);
  }

  protected cerrar(): void {
    this.elegida.set(null);
  }

  protected generar(): void {
    this.elegida.set(null);
    this.generando.set(true);
  }

  protected async bajarLote(id: string): Promise<void> {
    this.errorPdf.set('');
    this.bajando.set(true);
    try {
      descargarArchivo(archivoLote(id), await this.api.pdfLote(id));
    } catch {
      this.errorPdf.set('No se pudo descargar el PDF del lote. Si todas sus ovitrampas están retiradas, no queda nada que imprimir.');
    } finally {
      this.bajando.set(false);
    }
  }
}
