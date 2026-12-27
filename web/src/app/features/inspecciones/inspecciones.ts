import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { AlertasApi, Trampa } from '../../core/alertas-api';
import { descargar } from '../../core/csv';
import { desdeDia, fechaHora, hastaDia } from '../../core/fechas';
import { FiltrosInspeccion, Inspeccion, InspeccionesApi } from '../../core/inspecciones-api';
import { Rotulo, rotular } from '../../core/nombres';
import { Parroquias } from '../../core/parroquias';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { NotaParroquia } from '../../ui/nota-parroquia';
import { Paginacion } from '../../ui/paginacion';
import { Foto, Fotos } from '../../ui/fotos';
import { PanelLateral } from '../../ui/panel-lateral';
import { AGUA, CANALES, TIPOS, csvInspecciones, validacion } from './exportar';

const TAMANO = 20;
const LOTE = 100;
const TOPE_CSV = 5000;
const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

/** «Bellamaría (Balsas)» → «bellamaria-balsas». */
const enArchivo = (nombre: string) => nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const SIN_FILTROS = { tipo: '', desde: '', hasta: '', conFoto: false };

@Component({
  selector: 'app-inspecciones',
  imports: [EncabezadoPagina, Esqueleto, EstadoError, EstadoVacio, Fotos, NotaParroquia, Paginacion, PanelLateral],
  templateUrl: './inspecciones.html',
  styleUrl: './inspecciones.scss',
})
export class Inspecciones {
  private readonly api = inject(InspeccionesApi);
  private readonly catalogo = inject(AlertasApi);
  private readonly router = inject(Router);
  private readonly parroquia = inject(Parroquias).elegida;

  protected readonly tipos = Object.entries(TIPOS);
  protected readonly nombreTipo = TIPOS;
  protected readonly agua = AGUA;
  protected readonly canales = CANALES;
  protected readonly validacion = validacion;
  protected readonly fechaHora = fechaHora;
  protected readonly numero = (n: number) => numero.format(n);
  protected readonly tamano = TAMANO;

  protected readonly filtros = signal(SIN_FILTROS);
  protected readonly sinFiltros = SIN_FILTROS;
  protected readonly pagina = signal(1);
  protected readonly datos = signal<{ items: Inspeccion[]; total: number } | 'cargando' | 'error'>('cargando');
  private readonly zonas = signal<{ id: string; nombre: string }[]>([]);
  private readonly trampas = signal<Trampa[]>([]);
  protected readonly detalle = signal<Inspeccion | null>(null);
  /** Se piden al abrir el detalle, con la sesión. */
  protected readonly fotos = computed<Foto[]>(() => {
    const i = this.detalle();
    return (i?.fotos ?? []).map((id, n) => ({
      id: `${i!.id}/${id}`,
      alt: `Foto ${n + 1} de la inspección del ${fechaHora(i!.timestamp)}`,
      mini: () => this.api.foto(i!.id, id),
    }));
  });
  protected readonly exportando = signal(false);
  protected readonly avisoCsv = signal('');
  private pedido = 0;

  protected readonly rangoInvalido = computed(() => {
    const { desde, hasta } = this.filtros();
    return !!desde && !!hasta && desde > hasta;
  });

  protected readonly hayFiltros = computed(() => Object.values(this.filtros()).some(Boolean));
  protected readonly resumen = computed(() => {
    const d = this.datos();
    return `Más recientes primero${typeof d === 'string' || !d.total ? '' : `, ${numero.format(d.total)} ${this.hayFiltros() || this.parroquia() ? 'con estos filtros' : 'en total'}`}`;
  });
  /** La lectura más alta de la página: con ella se comparan las demás. */
  protected readonly mayor = computed(() => {
    const d = this.datos();
    return Math.max(1, ...(typeof d === 'string' ? [] : d.items.map((i) => i.formulario.huevos)));
  });

  constructor() {
    let codigo = this.parroquia()?.codigo;
    effect(() => {
      const nuevo = this.parroquia()?.codigo;
      if (nuevo === codigo) return;
      codigo = nuevo;
      untracked(() => {
        this.cerrar();
        this.filtrar({});
      });
    });
    void this.cargar();
    void this.catalogo.zonas().then((z) => this.zonas.set(z), () => {});
    void this.catalogo.trampas().then((t) => this.trampas.set(t), () => {});
  }

  private readonly simulado = inject(Simulado);
  /** El nombre tal cual, para la exportación, que declara lo simulado. */
  private readonly nombreZona = (id: string) => this.zonas().find((z) => z.id === id)?.nombre ?? id;
  protected readonly zona = (id: string) => quitarSufijoSimulado(this.nombreZona(id));
  protected trampa(i: Inspeccion): Rotulo | null {
    const codigo = this.trampas().find((t) => t.objeto_id === i.objeto_id)?.nombre;
    const zona = this.zonas().find((z) => z.id === i.zona_id)?.nombre;
    if (!codigo) return null;
    const r = rotular(codigo, zona && quitarSufijoSimulado(zona));
    return { nombre: this.simulado.codigo(r.nombre), codigo: this.simulado.codigo(r.codigo) };
  }

  private consulta(): Omit<FiltrosInspeccion, 'tamano'> {
    const { tipo, desde, hasta, conFoto } = this.filtros();
    return { con_foto: conFoto, tipo, desde: desdeDia(desde), hasta: hastaDia(hasta), parroquia: this.parroquia()?.codigo };
  }

  protected async cargar(): Promise<void> {
    const pedido = ++this.pedido;
    this.datos.set('cargando');
    try {
      const r = await this.api.listar({ ...this.consulta(), pagina: this.pagina(), tamano: TAMANO });
      if (pedido === this.pedido) this.datos.set(r);
    } catch {
      if (pedido === this.pedido) this.datos.set('error');
    }
  }

  protected filtrar(cambio: Partial<typeof SIN_FILTROS>): void {
    this.filtros.update((f) => ({ ...f, ...cambio }));
    this.pagina.set(1);
    this.avisoCsv.set('');
    if (!this.rangoInvalido()) void this.cargar();
  }

  protected ir(pagina: number): void {
    this.pagina.set(pagina);
    void this.cargar();
  }

  protected abrir(i: Inspeccion): void {
    this.detalle.set(i);
  }

  protected cerrar(): void {
    this.detalle.set(null);
  }

  protected verEnMapa(i: Inspeccion): void {
    const [lng, lat] = i.gps.coordinates;
    void this.router.navigate(['/mapa'], { queryParams: { lat, lng, etiqueta: this.trampa(i)?.nombre ?? 'Inspección' } });
  }

  protected async exportar(): Promise<void> {
    this.exportando.set(true);
    this.avisoCsv.set('');
    const consulta = this.consulta();
    const lugar = this.parroquia();
    const sufijo = lugar ? `-${enArchivo(lugar.etiqueta)}` : '';
    try {
      // Por id: si llega una inspección a media descarga, las páginas se corren
      const todas = new Map<string, Inspeccion>();
      let total = 0;
      for (let pagina = 1; pagina === 1 || (pagina - 1) * LOTE < Math.min(total, TOPE_CSV); pagina++) {
        const r = await this.api.listar({ ...consulta, pagina, tamano: LOTE });
        total = r.total;
        for (const i of r.items) todas.set(i.id, i);
      }
      descargar(`SIMULADO-inspecciones${sufijo}.csv`, csvInspecciones([...todas.values()], this.nombreZona));
      if (total > TOPE_CSV) this.avisoCsv.set(`Se exportaron las ${TOPE_CSV} más recientes de ${total}. Acota las fechas para el resto.`);
    } catch {
      this.avisoCsv.set('No se pudo exportar. Vuelve a intentarlo.');
    } finally {
      this.exportando.set(false);
    }
  }
}
