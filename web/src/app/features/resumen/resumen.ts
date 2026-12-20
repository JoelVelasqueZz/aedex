import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { AlertasApi } from '../../core/alertas-api';
import { SeveridadAlerta, SEVERIDADES } from '../../core/preferencias';
import { Canton } from '../../core/canton';
import { PROVINCIA, delCanton } from '../../core/cantones';
import { semanaEpi } from '../../core/semana';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Barras } from '../../ui/graficos/barras';
import { Icono } from '../../ui/icono';
import { SerieSemanal } from '../../ui/graficos/serie-semanal';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import { EstadoDatos, TarjetaIndicador } from '../../ui/tarjeta-indicador';
import { GeolabApi } from '../mapa/geolab-api';
import { Densidad } from '../mapa/tipos';
import { OperacionApi, Cobertura } from './operacion-api';
import { OperacionSemanal } from './operacion-semanal';
import { agruparSemanas, topBarrios } from './resumen-datos';

interface Registro {
  fecha: Date;
  huevos: number;
  ovitrampa: string;
  canton?: string;
}

interface Cifras {
  valor: number;
  anterior: number | null;
  promedio: number | null;
}

const SEMANA_MS = 7 * 86_400_000;
const porcentaje = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
/** La API entrega hasta 100 por consulta, de la más nueva a la más antigua. */
const MAXIMO_ALERTAS = 100;
const BARRIOS = 8;
type Filtro = { zona_id?: string; ninguna?: boolean };
const SIN_FILTRO: Filtro = {};
const NOMBRES: Record<SeveridadAlerta, [string, string]> = {
  CRITICA: ['Crítica', 'críticas'], ALTA: ['Alta', 'altas'], MEDIA: ['Media', 'medias'], BAJA: ['Baja', 'bajas'],
};
const fecha = new Intl.DateTimeFormat('es-EC', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'America/Guayaquil' });

/**
 * Valor de la semana que empieza en `inicio`, la anterior y el promedio de las que ya tenían datos.
 * Con `ceroEsDato`, una semana anterior sin registros cuenta como cero (alertas), no como falta de datos.
 */
function comparar<T extends { fecha: Date }>(registros: T[], inicio: number, medir: (lista: T[]) => number, ceroEsDato = false): Cifras {
  const semana = (desde: number) => medir(registros.filter((r) => r.fecha.getTime() >= desde && r.fecha.getTime() < desde + SEMANA_MS));
  const primera = Math.min(...registros.map((r) => semanaEpi(r.fecha).inicio.getTime()));
  const previas: number[] = [];
  for (let s = inicio - SEMANA_MS; s >= primera; s -= SEMANA_MS) previas.push(semana(s));
  return {
    valor: semana(inicio),
    anterior: previas[0] ?? (ceroEsDato ? semana(inicio - SEMANA_MS) : null),
    promedio: previas.length ? previas.reduce((a, b) => a + b, 0) / previas.length : null,
  };
}

@Component({
  selector: 'app-resumen',
  imports: [Barras, EncabezadoPagina, EstadoVacio, Icono, OperacionSemanal, SerieSemanal, TarjetaGrafico, TarjetaIndicador],
  template: `
    <div class="contenido">
      <app-encabezado-pagina titulo="Resumen" [sobretitulo]="subtitulo()" [simulado]="true" />
      @if (!canton().conDatos) {
        <app-estado-vacio [titulo]="canton().nombre + ': sin datos todavía'" texto="Elige en la barra toda la provincia o un cantón con datos." />
      } @else {
        <div class="rejilla">
          @for (t of tarjetas(); track t.titulo) {
            <app-tarjeta-indicador
              [titulo]="t.titulo"
              [fuente]="t.fuente"
              [estado]="t.estado"
              [valor]="t.cifras?.valor ?? null"
              [anterior]="t.cifras?.anterior ?? null"
              [promedio]="t.cifras?.promedio ?? null"
              [vacio]="t.vacio"
              [cifra]="t.cifra"
              [detalle]="t.detalle"
              [simulado]="true"
              (reintentar)="t.reintentar()"
            />
          }
        </div>
        @if (posteriores(); as n) {
          <p class="informativo" role="status"><app-icono nombre="info" />La tarjeta cuenta solo la semana {{ numeroSemana() }}. Hay {{ n }} {{ n === 1 ? 'alerta urgente posterior' : 'alertas urgentes posteriores' }}; el contador de la barra suma las de todas las semanas.</p>
        }
        <div class="graficos">
          @let s = serie();
          <app-tarjeta-grafico class="ancho" titulo="Focos y huevos por semana" fuente="Geobase simulada (inspection-service), últimas 12 semanas" [simulado]="true" [estado]="s.estado" [descripcion]="s.descripcion" [nota]="s.nota" [tabla]="s.tabla" (reintentar)="cargarFocos()">
            <app-serie-semanal nombre="Focos" [datos]="s.focos" />
            <app-serie-semanal nombre="Huevos" forma="rombo" [datos]="s.huevos" />
            <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
          </app-tarjeta-grafico>
          @let v = porSeveridad();
          <app-tarjeta-grafico titulo="Alertas por severidad" fuente="Alertas del sistema (notification-service), todo el historial" [simulado]="true" [estado]="v.estado" [descripcion]="v.descripcion" [tabla]="v.tabla" (reintentar)="cargarSeveridades()">
            <app-barras [filas]="v.barras" />
            <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
          </app-tarjeta-grafico>
          @let b = porBarrio();
          <app-tarjeta-grafico titulo="Barrios con más focos" fuente="Geobase simulada (inspection-service), todo el periodo" [simulado]="true" [estado]="b.estado" [descripcion]="b.descripcion" [tabla]="b.tabla" (reintentar)="cargarBarrios()">
            <app-barras [filas]="b.barras" />
            <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
          </app-tarjeta-grafico>
        </div>
        <app-operacion-semanal />
        <p class="suave nota">Datos preliminares, sujetos a cambios.</p>
      }
    </div>
  `,
  styles: `
    .contenido { max-width: 1200px; margin: 0 auto; }
    /* 4, 2 o 1 columnas: nunca tres y una suelta */
    .rejilla { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--espacio-4); }
    @media (max-width: 1150px) { .rejilla { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
    @media (max-width: 560px) { .rejilla { grid-template-columns: minmax(0, 1fr); } }
    .graficos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-4); margin-top: var(--espacio-4); }
    .ancho { grid-column: 1 / -1; }
    @media (max-width: 800px) { .graficos { grid-template-columns: minmax(0, 1fr); } }
    .nota { margin: var(--espacio-5) 0 0; }
    .informativo { display: flex; align-items: flex-start; gap: var(--espacio-3); margin: var(--espacio-4) 0 0; padding: var(--espacio-3) var(--espacio-4); background: var(--superficie); border: 1px solid var(--borde); border-radius: var(--radio-s); }
    .informativo app-icono { color: var(--suave); }
  `,
})
export class Resumen {
  private readonly geolab = inject(GeolabApi);
  private readonly api = inject(AlertasApi);
  private readonly operacion = inject(OperacionApi);
  protected readonly canton = inject(Canton).actual;

  /** Los de toda la provincia: de ellos sale la semana. */
  private readonly todos = signal<Registro[] | 'cargando' | 'error'>('cargando');
  private readonly cobertura = signal<Cobertura | 'cargando' | 'error'>('cargando');
  private readonly zonasDelCanton = signal<string[]>([]);
  private turnoAlertas = 0;
  private turnoTotales = 0;
  private turnoCobertura = 0;
  private readonly alertas = signal<{ fecha: Date }[] | 'cargando' | 'error'>('cargando');

  private readonly totales = signal<number[] | 'cargando' | 'error'>('cargando');
  private readonly barrios = signal<Densidad[] | 'cargando' | 'error'>('cargando');

  /** La semana de la última fecha con datos de la geobase. */
  private readonly semana = computed(() => {
    const f = this.todos();
    if (typeof f === 'string' || !f.length) return null;
    const ultima = new Date(Math.max(...f.map((r) => r.fecha.getTime())));
    return { ...semanaEpi(ultima), ultima };
  });

  private readonly focos = computed(() => {
    const f = this.todos();
    return typeof f === 'string' ? f : f.filter((r) => delCanton(this.canton(), r.canton));
  });

  /** Un cantón sin ninguna ovitrampa leída en la semana mostrada: un cero sería engañoso. */
  protected readonly sinLecturas = computed(() => {
    const [focos, semana, cobertura] = [this.focos(), this.semana(), this.cobertura()];
    if (this.canton().id === PROVINCIA || typeof focos === 'string') return false;
    const inicio = semana?.inicio.getTime() ?? 0;
    if (focos.some((f) => f.fecha.getTime() >= inicio && f.fecha.getTime() < inicio + SEMANA_MS)) return false;
    if (typeof cobertura === 'string') return cobertura === 'error' && !focos.length;
    const zonas = new Set(this.zonasDelCanton());
    return !cobertura.zonas.some((z) => zonas.has(z.zona_id) && z.visitadas > 0);
  });

  private readonly sinFocosEnLaSemana = computed(() => {
    const [focos, semana] = [this.focos(), this.semana()];
    if (this.canton().id === PROVINCIA || typeof focos === 'string' || !semana) return false;
    const inicio = semana.inicio.getTime();
    return !focos.some((f) => f.fecha.getTime() >= inicio && f.fecha.getTime() < inicio + SEMANA_MS);
  });

  /** Un cantón con ovitrampas leídas y ningún foco: cuántas se leyeron. Si no es el caso, null. */
  private readonly sinFocos = computed(() => {
    const cobertura = this.cobertura();
    if (!this.sinFocosEnLaSemana() || typeof cobertura === 'string') return null;
    const zonas = new Set(this.zonasDelCanton());
    const leidas = cobertura.zonas.filter((z) => zonas.has(z.zona_id)).reduce((s, z) => s + z.visitadas, 0);
    return leidas ? `${leidas} ${leidas === 1 ? 'ovitrampa leída' : 'ovitrampas leídas'}` : null;
  });

  protected readonly tituloVacio = computed(() =>
    this.sinLecturas() ? 'Sin lecturas' : this.sinFocos() ? 'Sin focos esta semana' : 'Sin datos',
  );

  protected readonly textoVacio = computed(() => {
    const leidas = this.sinFocos();
    return leidas ? `${leidas}, ninguna con huevos.` : 'No hay nada que graficar en este periodo.';
  });

  private readonly semanal = viewChild(OperacionSemanal);

  /** Sigue la semana elegida en la tarjeta de cobertura de abajo y usa sus mismos datos. */
  private readonly tarjetaCobertura = computed(() => {
    const c = this.semanal()?.resumenCobertura();
    const total = c?.estado === 'ok' ? c.total : null;
    return {
      titulo: 'Cobertura de ovitrampas',
      fuente: 'Inspecciones frente a ovitrampas activas (inspection-service)',
      estado: c?.estado ?? ('cargando' as EstadoDatos),
      cifras: null,
      cifra: total ? `${total.visitadas} de ${total.activas}` : null,
      detalle: total ? `${porcentaje.format(total.porcentaje ?? 0)} % visitadas en la semana ${c!.semana}` : '',
      vacio: this.canton().id === PROVINCIA ? (c?.sinLecturas ?? '') : 'Sin lecturas',
      reintentar: () => this.semanal()?.reintentarCobertura(),
    };
  });

  protected readonly subtitulo = computed(() => {
    const s = this.semana();
    return s ? `Semana epidemiológica ${s.semana} · Actualizado: ${fecha.format(s.ultima)}` : 'Indicadores semanales';
  });

  protected readonly numeroSemana = computed(() => this.semana()?.semana);

  protected readonly posteriores = computed(() => {
    const [s, a] = [this.semana(), this.alertas()];
    return s && typeof a !== 'string' ? a.filter((x) => x.fecha >= s.fin).length : 0;
  });

  protected readonly tarjetas = computed(() => {
    const [focos, alertas, semana] = [this.focos(), this.alertas(), this.semana()];
    const inicio = semana?.inicio.getTime();
    const sinLecturas = this.sinLecturas();
    const sinFocos = this.sinFocos();
    // Hasta saber cuántas se leyeron, un cero no se puede explicar
    const porSaber = this.sinFocosEnLaSemana() && this.cobertura() === 'cargando';
    const vacio = sinLecturas ? 'Sin lecturas' : 'Sin datos en este periodo.';
    const estado = (datos: unknown[] | string): EstadoDatos =>
      typeof datos === 'string' ? (datos as EstadoDatos) : inicio === undefined || sinLecturas ? 'vacio' : 'ok';
    const geobase = (titulo: string, medir: (l: Registro[]) => number) => ({
      titulo,
      fuente: 'Geobase simulada (inspection-service)',
      estado: porSaber ? ('cargando' as EstadoDatos) : sinFocos ? ('vacio' as EstadoDatos) : estado(focos),
      cifras: typeof focos !== 'string' && inicio !== undefined ? comparar(focos, inicio, medir) : null,
      cifra: null,
      detalle: '',
      vacio: sinFocos ? `Sin focos esta semana · ${sinFocos}` : vacio,
      reintentar: () => void this.cargarFocos(),
    });
    return [
      geobase('Focos', (l) => l.length),
      geobase('Huevos', (l) => l.reduce((s, r) => s + r.huevos, 0)),
      this.tarjetaCobertura(),
      {
        titulo: 'Alertas críticas y altas',
        fuente: 'Alertas del sistema (notification-service), por fecha de inspección',
        // Sin semana de la geobase no hay qué contar, pero el error de las alertas sigue siendo suyo
        estado: estado(alertas),
        cifras: typeof alertas !== 'string' && inicio !== undefined ? comparar(alertas, inicio, (l) => l.length, true) : null,
        cifra: null,
        detalle: '',
        vacio,
        reintentar: () => void this.cargarAlertas(),
      },
    ];
  });

  protected readonly serie = computed(() => {
    const [focos, semana] = [this.focos(), this.semana()];
    const semanas = typeof focos !== 'string' && semana ? agruparSemanas(focos, semana.inicio) : [];
    const estado: EstadoDatos = typeof focos === 'string' ? focos : !this.sinLecturas() && semanas.some((s) => s.focos) ? 'ok' : 'vacio';
    let descripcion = '';
    if (estado === 'ok') {
      const total = semanas.reduce((a, s) => a + s.focos, 0);
      const alta = semanas.reduce((a, s) => (s.focos > a.focos ? s : a));
      const ultima = semanas.at(-1)!;
      descripcion = `En las últimas ${semanas.length} semanas hubo ${total} focos. La semana con más fue la S${alta.semana}, con ${alta.focos}; la última, S${ultima.semana}, tuvo ${ultima.focos} ${ultima.focos === 1 ? 'foco' : 'focos'} y ${ultima.huevos} ${ultima.huevos === 1 ? 'huevo' : 'huevos'}.`;
    }
    // Solo si antes de la primera semana con focos no hay ninguno, tampoco fuera de las 12 mostradas
    let nota = '';
    const leidas = this.sinFocos();
    const primera = semanas.findIndex((s) => s.focos);
    if (estado === 'ok' && leidas) {
      nota = `Sin focos esta semana: ${leidas}, ninguna con huevos.`;
    } else if (primera > 0 && typeof focos !== 'string') {
      const total = semanas.reduce((a, s) => a + s.focos, 0);
      const hastaHoy = focos.filter((f) => f.fecha.getTime() < semana!.fin.getTime()).length;
      if (hastaHoy === total) nota = `Sin focos registrados en la geobase simulada antes de la semana ${semanas[primera].semana}.`;
    }
    return {
      estado,
      descripcion,
      nota,
      focos: semanas.map((s) => ({ etiqueta: `S${s.semana}`, valor: s.focos })),
      huevos: semanas.map((s) => ({ etiqueta: `S${s.semana}`, valor: s.huevos })),
      tabla: { columnas: ['Semana', 'Desde', 'Focos', 'Huevos'], filas: semanas.map((s) => [`S${s.semana}`, s.desde, s.focos, s.huevos]) },
    };
  });

  protected readonly porSeveridad = computed(() => {
    const totales = this.totales();
    const lista = typeof totales === 'string' ? [] : [...SEVERIDADES].map((s, i) => ({ severidad: s, nombre: NOMBRES[s][0], valor: totales[i] }));
    const total = lista.reduce((a, x) => a + x.valor, 0);
    const estado: EstadoDatos = typeof totales === 'string' ? totales : total ? 'ok' : 'vacio';
    return {
      estado,
      descripcion: `${total} alertas en total: ${lista.map((x) => `${x.valor} ${NOMBRES[x.severidad][1]}`).join(', ')}.`,
      barras: lista,
      tabla: { columnas: ['Severidad', 'Alertas'], filas: lista.map((x) => [x.nombre, x.valor]) },
    };
  });

  protected readonly porBarrio = computed(() => {
    const barrios = this.barrios();
    const lista = typeof barrios === 'string' ? [] : topBarrios(barrios.filter((b) => delCanton(this.canton(), b.canton)), BARRIOS);
    const estado: EstadoDatos = typeof barrios === 'string' ? barrios : lista.length ? 'ok' : 'vacio';
    return {
      estado,
      descripcion: lista.length ? `El barrio con más focos es ${lista[0].nombre}, con ${lista[0].valor}. ${lista.length === 1 ? 'Se muestra 1 barrio' : `Se muestran ${lista.length} barrios`} con focos.` : '',
      barras: lista,
      tabla: { columnas: ['Barrio', 'Focos'], filas: lista.map((x) => [x.nombre, x.valor]) },
    };
  });

  constructor() {
    void this.cargarFocos();
    void this.cargarBarrios();
    // Las alertas se piden por cantón: el total no se puede repartir en el navegador
    effect(() => {
      if (!this.canton().conDatos) return;
      untracked(() => {
        void this.cargarAlertas();
        void this.cargarSeveridades();
      });
    });
    effect(() => {
      const [canton, semana] = [this.canton(), this.semana()];
      if (canton.id === PROVINCIA || !canton.conDatos || !semana) return;
      untracked(() => void this.cargarCobertura(`${semana.anio}-${String(semana.semana).padStart(2, '0')}`));
    });
  }

  /** `zona_id` para las alertas de un cantón: sus zonas separadas por comas. */
  private async filtroDeZonas(): Promise<Filtro> {
    const canton = this.canton();
    const ids = (await this.api.zonas()).filter((z) => z.parroquia === canton.nombre).map((z) => z.id);
    this.zonasDelCanton.set(ids);
    return ids.length ? { zona_id: ids.join(',') } : { ninguna: true };
  }

  private async cargarCobertura(semana: string): Promise<void> {
    const turno = ++this.turnoCobertura;
    this.cobertura.set('cargando');
    try {
      const datos = await this.operacion.cobertura(semana);
      if (turno === this.turnoCobertura) this.cobertura.set(datos);
    } catch {
      if (turno === this.turnoCobertura) this.cobertura.set('error');
    }
  }

  protected async cargarSeveridades(): Promise<void> {
    const turno = ++this.turnoTotales;
    this.totales.set('cargando');
    try {
      // En la provincia no se espera nada: las peticiones salen en el acto
      const { zona_id, ninguna } = this.canton().id === PROVINCIA ? SIN_FILTRO : await this.filtroDeZonas();
      const paginas = ninguna ? [] : await Promise.all(SEVERIDADES.map((severidad) => this.api.listar({ severidad, zona_id, tamano: 1 })));
      if (turno === this.turnoTotales) this.totales.set(SEVERIDADES.map((_, i) => paginas[i]?.total ?? 0));
    } catch {
      if (turno === this.turnoTotales) this.totales.set('error');
    }
  }

  protected async cargarBarrios(): Promise<void> {
    this.barrios.set('cargando');
    try {
      this.barrios.set(await this.geolab.densidad({}));
    } catch {
      this.barrios.set('error');
    }
  }

  protected async cargarFocos(): Promise<void> {
    this.todos.set('cargando');
    try {
      const g = await this.geolab.focos();
      this.todos.set(
        g.features.map((f) => ({
          fecha: new Date(f.properties.fecha!),
          huevos: f.properties.huevos ?? 0,
          ovitrampa: f.properties.ovitrampa_id ?? f.id,
          canton: f.properties.canton,
        })),
      );
    } catch {
      this.todos.set('error');
    }
  }

  private async cargarAlertas(): Promise<void> {
    const turno = ++this.turnoAlertas;
    this.alertas.set('cargando');
    try {
      // En la provincia no se espera nada: las peticiones salen en el acto
      const { zona_id, ninguna } = this.canton().id === PROVINCIA ? SIN_FILTRO : await this.filtroDeZonas();
      const paginas = ninguna
        ? []
        : await Promise.all((['CRITICA', 'ALTA'] as const).map((severidad) => this.api.listar({ severidad, zona_id, tamano: MAXIMO_ALERTAS })));
      if (turno === this.turnoAlertas) this.alertas.set(paginas.flatMap((p) => p.items).map((a) => ({ fecha: new Date(a.ocurrida_en) })));
    } catch {
      if (turno === this.turnoAlertas) this.alertas.set('error');
    }
  }
}
