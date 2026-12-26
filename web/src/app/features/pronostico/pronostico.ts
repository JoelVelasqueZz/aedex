import { Component, computed, inject, signal } from '@angular/core';
import { Icono } from '../../ui/icono';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import { Modelo, Pronostico as Datos, PronosticoApi, ProvinciaRiesgo } from './pronostico-api';
import { ChipRiesgo } from './vista/chip-riesgo';
import { ClimaContexto, mesDe, temperatura } from './vista/clima-contexto';
import { DosMedidas } from './vista/dos-medidas';
import { ErroresHorizonte } from './vista/errores-horizonte';
import { LineaTiempo } from './vista/linea-tiempo';
import { acierto, comparacion, diasDeLaSemana, diasEntre, entero, menosSegura, proximas, titular, vigencia } from './vista/respuesta';
import { TablaSemanas } from './vista/tabla-semanas';
import { Situacion, SituacionActual } from './vista/situacion-actual';
import { DatosLinea, NOMBRE_TENDENCIA, Nivel, Oni } from './vista/tipos';

type Carga<T> = T | 'cargando' | 'error';
const uno = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });
const EN_PARALELO = 6;
const ORDEN: Nivel[] = ['MUY_ALTO', 'ALTO', 'MEDIO', 'BAJO', 'SIN_DATOS'];

@Component({
  selector: 'app-pronostico',
  imports: [ChipRiesgo, ClimaContexto, DosMedidas, EncabezadoPagina, ErroresHorizonte, Esqueleto, EstadoError, Icono, LineaTiempo, SituacionActual, TablaSemanas, TarjetaGrafico],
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
  protected readonly nombreTendencia = NOMBRE_TENDENCIA;

  protected readonly iba = { SUBE: 'Subía', BAJA: 'Bajaba', ESTABLE: 'Seguía estable' };
  protected readonly n = entero;
  protected readonly decimal = (v: number) => uno.format(v);
  protected readonly hoy = new Date();
  protected readonly rangos = [{ semanas: 13, texto: '3 meses' }, { semanas: 26, texto: '6 meses' }, { semanas: 52, texto: '1 año' }];
  protected readonly pasadas = signal(26);

  private readonly listo = computed(() => {
    const d = this.datos();
    return typeof d === 'string' ? null : d;
  });
  protected readonly vigencia = computed(() => {
    const p = this.listo()?.p;
    return p?.disponible ? vigencia(p.pronostico, this.hoy) : null;
  });
  protected readonly titular = computed(() => titular(this.listo()!.p.nombre, this.vigencia()!, this.listo()!.p.tendencia));
  protected readonly menosSegura = menosSegura;
  private readonly resumidas = computed(() => {
    const v = this.vigencia();
    return v ? proximas(v) : [];
  });
  /** El mismo promedio que usa el servidor para la tendencia: nunca sobre semanas que no existen. */
  protected readonly promedioPrevisto = computed(() => {
    const l = this.resumidas();
    return l.reduce((s, x) => s + x.casos, 0) / Math.max(1, l.length);
  });
  protected readonly cuantasEstimadas = computed(() => {
    const n = this.resumidas().length;
    return n === 1 ? 'la única estimada que queda' : `las ${n} estimadas`;
  });
  protected readonly desvio = computed(() => this.listo()?.p.errorPorHorizonte?.[String(this.vigencia()?.foco.horizonte)] ?? null);
  /** Parte de las semanas de prueba que cayó dentro del margen, de cada 10. */
  protected readonly cobertura = computed(() => {
    const c = this.modelo()?.metricas.coberturaIntervalo80;
    return c === undefined ? null : Math.round(c * 10);
  });

  protected readonly cuantas = computed(() => this.resumidas().length);
  /** Con una sola semana por delante el promedio es la misma cifra: no se repite. */
  protected readonly diasEstimadas = computed(() => {
    const l = this.resumidas();
    return l.length > 1 ? diasEntre(l[0].fechaInicio, l.at(-1)!.fechaInicio) : '';
  });
  protected readonly diasReferencia = computed(() => {
    const s = this.listo()?.p.referenciaTendencia?.semanas ?? [];
    return s.length ? `, del ${diasEntre(s[0].fechaInicio, s.at(-1)!.fechaInicio)}` : '';
  });
  protected readonly resumenSeguridad = computed(() => {
    const c = this.cobertura();
    return c === null ? 'El margen y cuánto suele equivocarse' : `El margen acierta ${c} de cada 10 semanas`;
  });

  /** El último dato publicado puede ir por encima de lo estimado: se explica por qué no se compara con él. */
  protected readonly porque = computed(() => {
    const p = this.listo()?.p;
    const ultimo = p?.observado.at(-1);
    if (!p?.tendencia || !p.referenciaTendencia || !ultimo?.preliminar) return '';
    return `Los ${entero(ultimo.casos)} casos del ${diasDeLaSemana(ultimo.fechaInicio)} no se usan para comparar porque el Ministerio aún no los confirma y pueden cambiar.`;
  });
  private readonly FRASE = {
    siempre: 'falla menos que repetir el último dato confirmado',
    promedio: 'se desvía menos en promedio que repetir el último dato, pero no siempre en los fallos grandes',
    'a-veces': 'no siempre mejora a repetir el último dato confirmado',
  };
  protected readonly resumenErrores = computed(() => {
    const p = this.listo()?.p;
    return p?.errorPorHorizonte ? `En ${p.nombre} ${this.FRASE[comparacion(p.errorPorHorizonte)]}` : 'Comparado con repetir el último dato confirmado';
  });
  protected readonly resumenNacionalErrores = computed(() => {
    const m = this.modelo();
    return m ? `En el conjunto del país, ${this.FRASE[comparacion(m.metricas.porHorizonte)]}.` : '';
  });
  /** Dos series del mismo origen se citan una vez. */
  protected readonly fuentes = computed(() => {
    const vistas = this.listo()?.p.fuentes ?? [];
    return vistas.filter((f, i) => vistas.findIndex((x) => x.enlace === f.enlace && x.atribucion === f.atribucion) === i);
  });

  /** Cada provincia en la semana en curso. `/riesgo` solo trae la primera del pronóstico: se pide una a una, al abrir la tabla. */
  protected readonly semanal = signal<Datos[] | 'cargando' | null>(null);
  private readonly focoProvincias = computed(() => {
    const s = this.semanal();
    const lista = Array.isArray(s) ? s.find((p) => p.disponible)?.pronostico : this.provincias().flatMap((p) => p.proximaSemana ?? []).slice(0, 1);
    return vigencia(lista ?? [], this.hoy);
  });
  private readonly filasProvincias = computed(() => {
    const s = this.semanal();
    const detalle = new Map(Array.isArray(s) ? s.map((p) => [p.provincia, p]) : []);
    const fecha = this.focoProvincias()?.foco.fechaInicio;
    return this.provincias().map((p) => {
      const previsto = detalle.size ? (detalle.get(p.provincia)?.pronostico.find((x) => x.fechaInicio === fecha) ?? null) : p.proximaSemana;
      return { ...p, previsto, nivel: previsto?.nivelRiesgo ?? p.nivelRiesgo };
    });
  });
  protected readonly tituloProvincias = computed(() => {
    const v = this.focoProvincias();
    return this.semanal() === 'cargando' || !v || (!this.semanal() && !this.fallaSemanal()) ? 'Todas las provincias' : `Todas las provincias, semana ${v.foco.semana}`;
  });
  protected readonly fallaSemanal = signal(false);
  protected readonly notaProvincias = computed(() => {
    const v = this.focoProvincias();
    if (!v) return '';
    if (this.fallaSemanal()) return `No se pudo consultar la semana actual: estas cifras son de la semana ${v.foco.semana}, la primera del pronóstico.`;
    if (v.vencido) return `Es la última semana calculada y ya pasó.`;
    const nota = menosSegura(v.foco) ? ' Está lejos del último dato confirmado: es menos segura.' : '';
    return `Lo que se espera ${v.foco.momento === 'actual' ? 'esta semana' : 'la próxima semana'}, ${v.foco.dias}.${nota}`;
  });
  protected readonly lugarEntreProvincias = computed(() => {
    if (!Array.isArray(this.semanal()) && !this.fallaSemanal()) return 'Riesgo y casos esperados en cada una';
    const con = this.filasProvincias().filter((p) => p.previsto);
    const orden = [...con].sort((a, b) => b.previsto!.tasaPor100000 - a.previsto!.tasaPor100000);
    const i = orden.findIndex((p) => p.provincia === this.provincia());
    return i < 0 ? '' : `${orden[i].nombre} es la número ${i + 1} de ${con.length} en casos por habitante`;
  });
  protected readonly resumenNacional = computed(() => {
    const s = this.situacion();
    const ultima = typeof s === 'string' ? undefined : s.casosSemanales.at(-1);
    return ultima ? `${entero(ultima.casos)} casos en la semana ${ultima.semana}${ultima.estado === 'OK' ? '' : ', cifra preliminar'}` : 'Sin datos';
  });
  protected readonly fuenteNacional = computed(() => {
    const s = this.situacion();
    return typeof s === 'string' || !s.fuenteDeCasos ? 'Ministerio de Salud Pública' : `${s.fuenteDeCasos}${s.fechaCorte ? `, datos hasta el ${s.fechaCorte.split('-').reverse().join('/')}` : ''}`;
  });
  protected readonly resumenClima = computed(() => {
    const o = this.listo()?.linea.oni.at(-1);
    return o ? `El Pacífico está ${temperatura(o)} (${mesDe(o)})` : 'Contexto de estas semanas';
  });

  protected readonly ordenadas = computed(() =>
    [...this.filasProvincias()].sort((a, b) => ORDEN.indexOf(a.nivel) - ORDEN.indexOf(b.nivel) || (b.previsto?.tasaPor100000 ?? 0) - (a.previsto?.tasaPor100000 ?? 0)),
  );

  /** Qué dijo la evaluación sobre El Niño, con las cifras del propio modelo. */
  protected readonly notaNino = computed(() => {
    const m = this.modelo();
    const sin = m?.aporteOni?.[`global-${m.receta.objetivo}-onino`];
    const con = m?.aporteOni?.[`global-${m.receta.objetivo}-oni${m.receta.rezago_oni}`];
    const base = 'El Niño se muestra como contexto.';
    if (sin === undefined || con === undefined) return base;
    return con < sin
      ? `${base} En las pruebas, tenerlo en cuenta redujo poco el error: de ${uno.format(sin)} a ${uno.format(con)} casos por semana.`
      : `${base} En las pruebas no mejoró el pronóstico: se desvió ${uno.format(sin)} casos por semana sin él y ${uno.format(con)} con él.`;
  });

  protected readonly grafico = computed(() => {
    const d = this.datos();
    if (typeof d === 'string') return null;
    const ultimo = d.p.observado.at(-1);
    const a = acierto(d.p.estimaciones, d.p.observado);
    const cuantas = (n: number) => (n === a!.total ? (n === 1 ? 'La semana' : `Las ${n} semanas`) : `${n} de las ${a!.total} semanas`);
    return {
      descripcion: ultimo ? `Último dato publicado: ${ultimo.casos} casos en la semana ${ultimo.semana}${ultimo.preliminar ? ', sin confirmar' : ''}.${this.pasadas() === 52 ? ' Los de hace un año también son casos reales, publicados por el Ministerio.' : ''}` : '',
      nota: a
        ? `${cuantas(a.dentro)} ya ${a.dentro === 1 ? 'publicada quedó' : 'publicadas después del cálculo quedaron'} dentro del margen${a.encima > a.total / 2 ? `, pero ${a.encima === a.total ? 'siempre' : `${a.encima} veces`} con más casos de los estimados: lo real puede ir por encima` : ''}.`
        : '',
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

  protected async cargarSemanal(): Promise<void> {
    if (this.semanal()) return;
    this.semanal.set('cargando');
    this.fallaSemanal.set(false);
    try {
      const codigos = this.provincias().map((p) => p.provincia);
      const todas: Datos[] = [];
      for (let i = 0; i < codigos.length; i += EN_PARALELO) {
        todas.push(...(await Promise.all(codigos.slice(i, i + EN_PARALELO).map((c) => this.api.pronostico(c)))));
      }
      this.semanal.set(todas);
    } catch {
      this.fallaSemanal.set(true);
      this.semanal.set(null);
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
