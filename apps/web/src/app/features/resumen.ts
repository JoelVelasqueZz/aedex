import { Component, computed, inject, signal } from '@angular/core';
import { AlertasApi } from '../core/alertas-api';
import { Canton } from '../core/canton';
import { semanaEpi } from '../core/semana';
import { EncabezadoPagina } from '../ui/encabezado-pagina';
import { EstadoVacio } from '../ui/estado-vacio';
import { EstadoDatos, TarjetaIndicador } from '../ui/tarjeta-indicador';
import { GeolabApi } from './mapa/geolab-api';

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
  imports: [EncabezadoPagina, EstadoVacio, TarjetaIndicador],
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
          <p class="aviso medio" role="status">Hay {{ n }} {{ n === 1 ? 'alerta urgente posterior' : 'alertas urgentes posteriores' }} a esta semana.</p>
        }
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
    .nota { margin: var(--espacio-5) 0 0; }
    .aviso { margin: var(--espacio-4) 0 0; }
  `,
})
export class Resumen {
  private readonly geolab = inject(GeolabApi);
  private readonly api = inject(AlertasApi);
  protected readonly canton = inject(Canton).actual;

  private readonly focos = signal<Registro[] | 'cargando' | 'error'>('cargando');
  private readonly alertas = signal<{ fecha: Date }[] | 'cargando' | 'error'>('cargando');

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

  constructor() {
    void this.cargarFocos();
    void this.cargarAlertas();
  }

  private async cargarFocos(): Promise<void> {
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
      const paginas = await Promise.all([this.api.listar('CRITICA', MAXIMO_ALERTAS), this.api.listar('ALTA', MAXIMO_ALERTAS)]);
      this.alertas.set(paginas.flatMap((p) => p.items).map((a) => ({ fecha: new Date(a.ocurrida_en) })));
    } catch {
      this.alertas.set('error');
    }
  }
}
