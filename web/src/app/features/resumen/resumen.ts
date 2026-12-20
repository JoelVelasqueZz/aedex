import { Component, computed, inject, signal } from '@angular/core';
import { AlertasApi } from '../../core/alertas-api';
import { SeveridadAlerta, SEVERIDADES } from '../../core/preferencias';
import { Canton } from '../../core/canton';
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
import { OperacionSemanal } from './operacion-semanal';
import { agruparSemanas, topBarrios } from './resumen-datos';

interface Registro {
  fecha: Date;
  huevos: number;
  ovitrampa: string;
}

interface Cifras {
  valor: number;
  anterior: number | null;
  promedio: number | null;
}

const SEMANA_MS = 7 * 86_400_000;
/** La API entrega hasta 100 por consulta, de la más nueva a la más antigua. */
const MAXIMO_ALERTAS = 100;
const BARRIOS = 8;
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
        <app-estado-vacio [titulo]="canton().nombre + ': sin datos todavía'" texto="Elige Machala en la barra para ver los indicadores." />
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
          </app-tarjeta-grafico>
          @let v = porSeveridad();
          <app-tarjeta-grafico titulo="Alertas por severidad" fuente="Alertas del sistema (notification-service), todo el historial" [simulado]="true" [estado]="v.estado" [descripcion]="v.descripcion" [tabla]="v.tabla" (reintentar)="cargarSeveridades()">
            <app-barras [filas]="v.barras" />
          </app-tarjeta-grafico>
          @let b = porBarrio();
          <app-tarjeta-grafico titulo="Barrios con más focos" fuente="Geobase simulada (inspection-service), todo el periodo" [simulado]="true" [estado]="b.estado" [descripcion]="b.descripcion" [tabla]="b.tabla" (reintentar)="cargarBarrios()">
            <app-barras [filas]="b.barras" />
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
  protected readonly canton = inject(Canton).actual;

  private readonly focos = signal<Registro[] | 'cargando' | 'error'>('cargando');
  private readonly alertas = signal<{ fecha: Date }[] | 'cargando' | 'error'>('cargando');

  private readonly totales = signal<number[] | 'cargando' | 'error'>('cargando');
  private readonly barrios = signal<Densidad[] | 'cargando' | 'error'>('cargando');

  /** La semana de la última fecha con datos de la geobase. */
  private readonly semana = computed(() => {
    const f = this.focos();
    if (typeof f === 'string' || !f.length) return null;
    const ultima = new Date(Math.max(...f.map((r) => r.fecha.getTime())));
    return { ...semanaEpi(ultima), ultima };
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
    const estado = (datos: unknown[] | string): EstadoDatos =>
      typeof datos === 'string' ? (datos as EstadoDatos) : inicio === undefined ? 'vacio' : 'ok';
    const geobase = (titulo: string, medir: (l: Registro[]) => number) => ({
      titulo,
      fuente: 'Geobase simulada (inspection-service)',
      estado: estado(focos),
      cifras: typeof focos !== 'string' && inicio !== undefined ? comparar(focos, inicio, medir) : null,
      reintentar: () => void this.cargarFocos(),
    });
    return [
      geobase('Focos', (l) => l.length),
      geobase('Huevos', (l) => l.reduce((s, r) => s + r.huevos, 0)),
      geobase('Ovitrampas con focos', (l) => new Set(l.map((r) => r.ovitrampa)).size),
      {
        titulo: 'Alertas críticas y altas',
        fuente: 'Alertas del sistema (notification-service), por fecha de inspección',
        // Sin semana de la geobase no hay qué contar, pero el error de las alertas sigue siendo suyo
        estado: estado(alertas),
        cifras: typeof alertas !== 'string' && inicio !== undefined ? comparar(alertas, inicio, (l) => l.length, true) : null,
        reintentar: () => void this.cargarAlertas(),
      },
    ];
  });

  protected readonly serie = computed(() => {
    const [focos, semana] = [this.focos(), this.semana()];
    const semanas = typeof focos !== 'string' && semana ? agruparSemanas(focos, semana.inicio) : [];
    const estado: EstadoDatos = typeof focos === 'string' ? focos : semanas.some((s) => s.focos) ? 'ok' : 'vacio';
    let descripcion = '';
    if (estado === 'ok') {
      const total = semanas.reduce((a, s) => a + s.focos, 0);
      const alta = semanas.reduce((a, s) => (s.focos > a.focos ? s : a));
      const ultima = semanas.at(-1)!;
      descripcion = `En las últimas ${semanas.length} semanas hubo ${total} focos. La semana con más fue la S${alta.semana}, con ${alta.focos}; la última, S${ultima.semana}, tuvo ${ultima.focos} ${ultima.focos === 1 ? 'foco' : 'focos'} y ${ultima.huevos} ${ultima.huevos === 1 ? 'huevo' : 'huevos'}.`;
    }
    // Solo si antes de la primera semana con focos no hay ninguno, tampoco fuera de las 12 mostradas
    let nota = '';
    const primera = semanas.findIndex((s) => s.focos);
    if (primera > 0 && typeof focos !== 'string') {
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
    const lista = typeof barrios === 'string' ? [] : topBarrios(barrios, BARRIOS);
    const estado: EstadoDatos = typeof barrios === 'string' ? barrios : lista.length ? 'ok' : 'vacio';
    return {
      estado,
      descripcion: lista.length ? `El barrio con más focos es ${lista[0].nombre}, con ${lista[0].valor}. Se muestran ${lista.length} barrios con focos.` : '',
      barras: lista,
      tabla: { columnas: ['Barrio', 'Focos'], filas: lista.map((x) => [x.nombre, x.valor]) },
    };
  });

  constructor() {
    void this.cargarFocos();
    void this.cargarAlertas();
    void this.cargarSeveridades();
    void this.cargarBarrios();
  }

  protected async cargarSeveridades(): Promise<void> {
    this.totales.set('cargando');
    try {
      const paginas = await Promise.all(SEVERIDADES.map((severidad) => this.api.listar({ severidad, tamano: 1 })));
      this.totales.set(paginas.map((p) => p.total));
    } catch {
      this.totales.set('error');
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
    this.focos.set('cargando');
    try {
      const g = await this.geolab.focos();
      this.focos.set(
        g.features.map((f) => ({
          fecha: new Date(f.properties.fecha!),
          huevos: f.properties.huevos ?? 0,
          ovitrampa: f.properties.ovitrampa_id ?? f.id,
        })),
      );
    } catch {
      this.focos.set('error');
    }
  }

  private async cargarAlertas(): Promise<void> {
    this.alertas.set('cargando');
    try {
      const paginas = await Promise.all([this.api.listar({ severidad: 'CRITICA', tamano: MAXIMO_ALERTAS }), this.api.listar({ severidad: 'ALTA', tamano: MAXIMO_ALERTAS })]);
      this.alertas.set(paginas.flatMap((p) => p.items).map((a) => ({ fecha: new Date(a.ocurrida_en) })));
    } catch {
      this.alertas.set('error');
    }
  }
}
