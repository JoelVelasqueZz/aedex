import { Component, computed, inject, signal } from '@angular/core';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import { Modelo, Pronostico as Datos, PronosticoApi, ProvinciaRiesgo } from './pronostico-api';
import { ChipRiesgo } from './vista/chip-riesgo';
import { ErroresHorizonte } from './vista/errores-horizonte';
import { columnas, numeroSemana } from './vista/linea';
import { LineaTiempo } from './vista/linea-tiempo';
import { Situacion, SituacionActual } from './vista/situacion-actual';
import { DatosLinea, NOMBRE_NIVEL, NOMBRE_TENDENCIA, Nivel, Oni } from './vista/tipos';

type Carga<T> = T | 'cargando' | 'error';
const ORDEN: Nivel[] = ['MUY_ALTO', 'ALTO', 'MEDIO', 'BAJO', 'SIN_DATOS'];

@Component({
  selector: 'app-pronostico',
  imports: [ChipRiesgo, EncabezadoPagina, ErroresHorizonte, Esqueleto, EstadoError, LineaTiempo, SituacionActual, TarjetaGrafico],
  templateUrl: './pronostico.html',
  styleUrl: './pronostico.scss',
})
export class Pronostico {
  private readonly api = inject(PronosticoApi);

  protected readonly provincia = signal('EL_ORO');
  protected readonly datos = signal<Carga<{ p: Datos; linea: DatosLinea }>>('cargando');
  protected readonly provincias = signal<ProvinciaRiesgo[]>([]);
  protected readonly modelo = signal<Modelo | null>(null);
  protected readonly situacion = signal<Carga<Situacion>>('cargando');
  protected readonly nombreNivel = NOMBRE_NIVEL;
  protected readonly nombreTendencia = NOMBRE_TENDENCIA;

  protected readonly subtitulo = computed(() => {
    const d = this.datos();
    return typeof d === 'string' ? 'Casos de dengue por semana' : `Datos publicados hasta la semana ${d.p.datosHasta.semana} de ${d.p.datosHasta.anio}`;
  });

  protected readonly ordenadas = computed(() =>
    [...this.provincias()].sort(
      (a, b) => ORDEN.indexOf(a.nivelRiesgo) - ORDEN.indexOf(b.nivelRiesgo) || (b.proximaSemana?.tasaPor100000 ?? 0) - (a.proximaSemana?.tasaPor100000 ?? 0),
    ),
  );

  /** Qué dijo la evaluación sobre El Niño, con las cifras del propio modelo. */
  protected readonly notaNino = computed(() => {
    const m = this.modelo();
    const sin = m?.aporteOni?.[`global-${m.receta.objetivo}-onino`];
    const con = m?.aporteOni?.[`global-${m.receta.objetivo}-oni${m.receta.rezago_oni}`];
    const base = 'El Niño se muestra como contexto.';
    if (sin === undefined || con === undefined) return base;
    return con < sin
      ? `${base} En la evaluación, incluirlo redujo poco el error (MAE ${sin} sin él, ${con} con él).`
      : `${base} En la evaluación no mejoró el modelo: el error medio fue ${sin} sin él y ${con} con él.`;
  });

  protected readonly grafico = computed(() => {
    const d = this.datos();
    if (typeof d === 'string') return null;
    const cols = columnas(d.linea);
    const ultimo = d.p.observado.at(-1);
    const filas = cols.map((c) => [
      `S${c.semana}`,
      c.observado && !c.observado.preliminar ? c.observado.casos : '',
      c.observado?.preliminar ? c.observado.casos : '',
      c.previsto ? Math.round(c.previsto.casos) : '',
      c.previsto ? `${Math.round(c.previsto.inferior)} a ${Math.round(c.previsto.superior)}` : '',
      c.lluvia === undefined ? '' : Math.round(c.lluvia),
      c.oni ?? '',
    ]);
    const origen = d.p.ultimaSemanaConfirmada;
    return {
      tabla: { columnas: ['Semana', 'Confirmado', 'Preliminar', 'Modelo', 'Intervalo 80 %', 'Lluvia (mm)', 'ONI'], filas },
      descripcion: ultimo ? `Último dato publicado: semana ${ultimo.semana}, ${ultimo.casos} casos${ultimo.preliminar ? ' (preliminar)' : ''}.` : '',
      nota: origen ? `El pronóstico parte de la SE ${origen.semana}, última semana confirmada. Lo publicado después es preliminar y no entra en el cálculo.` : '',
    };
  });

  constructor() {
    void this.cargar();
    void this.cargarProvincias();
    void this.cargarSituacion();
  }

  protected elegir(codigo: string): void {
    this.provincia.set(codigo);
    void this.cargar();
  }

  protected semana = (fecha: string) => numeroSemana(fecha);

  protected async cargar(): Promise<void> {
    const codigo = this.provincia();
    this.datos.set('cargando');
    try {
      const p = await this.api.pronostico(codigo);
      const primera = p.observado.at(-26) ?? p.observado[0];
      // Sin lluvia o sin ONI el gráfico se dibuja igual
      const [clima, oni] = await Promise.all([
        primera ? this.api.clima(codigo, `${primera.anio}-${String(primera.semana).padStart(2, '0')}`).then((r) => r.clima).catch(() => []) : [],
        this.api.enso().catch(() => [] as Oni[]),
      ]);
      if (codigo !== this.provincia()) return; // ya se eligió otra
      this.datos.set({
        p,
        linea: { observado: p.observado, estimaciones: p.estimaciones, pronostico: p.pronostico, ultimaSemanaConfirmada: p.ultimaSemanaConfirmada, lluvia: clima, oni },
      });
    } catch {
      if (codigo === this.provincia()) this.datos.set('error');
    }
  }

  private async cargarProvincias(): Promise<void> {
    try {
      const [r, modelo] = await Promise.all([this.api.riesgo(), this.api.modelo()]);
      this.provincias.set(r.provincias);
      this.modelo.set(modelo);
    } catch {
      this.provincias.set([]);
    }
  }

  protected async cargarSituacion(): Promise<void> {
    this.situacion.set('cargando');
    try {
      this.situacion.set(await this.api.situacion());
    } catch {
      this.situacion.set('error');
    }
  }
}
