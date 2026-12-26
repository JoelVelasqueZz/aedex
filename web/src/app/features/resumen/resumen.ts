import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Alerta, AlertasApi } from '../../core/alertas-api';
import { SeveridadAlerta, SEVERIDADES } from '../../core/preferencias';
import { Canton } from '../../core/canton';
import { CANTONES, PROVINCIA, delCanton } from '../../core/cantones';
import { ConteoParroquia, Parroquias, filtroAlertas, zonasDe } from '../../core/parroquias';
import { PARTES, ParteCanton } from '../../core/partes';
import { semanaEpi } from '../../core/semana';
import { Silueta } from '../../relieve/silueta';
import { EncabezadoPagina } from '../../ui/encabezado-pagina';
import { EstadoError } from '../../ui/estado-error';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Barras } from '../../ui/graficos/barras';
import { Icono } from '../../ui/icono';
import { SerieSemanal } from '../../ui/graficos/serie-semanal';
import { NotaParroquia } from '../../ui/nota-parroquia';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import { EstadoDatos, TarjetaIndicador } from '../../ui/tarjeta-indicador';
import { GeolabApi } from '../mapa/geolab-api';
import { Densidad } from '../mapa/tipos';
import { Cobertura, OperacionApi, Ranking } from './operacion-api';
import { ListaIntervenciones } from './lista-intervenciones';
import { OperacionSemanal } from './operacion-semanal';
import { agruparSemanas, lugarPrincipal, topBarrios } from './resumen-datos';

interface Registro {
  fecha: Date;
  huevos: number;
  ovitrampa: string;
  canton?: string;
  barrio?: string;
}

interface Cifras {
  valor: number;
  anterior: number | null;
  promedio: number | null;
}

const SEMANA_MS = 7 * 86_400_000;
const entero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 0 });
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

const diaMes = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'America/Guayaquil' });
/** «Del 13 al 19 de diciembre»; `fin` no está incluido. */
function dias(inicio: Date, fin: Date): string {
  const [a, b] = [diaMes.format(inicio), diaMes.format(fin.getTime() - 1)];
  return `${fin.getTime() > Date.now() ? 'Semana en curso,' : 'Del'} ${a.split(' de ')[1] === b.split(' de ')[1] ? a.split(' ')[0] : a} al ${b}`;
}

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
  imports: [Barras, EncabezadoPagina, EstadoError, EstadoVacio, Icono, ListaIntervenciones, NotaParroquia, OperacionSemanal, RouterLink, SerieSemanal, Silueta, TarjetaGrafico, TarjetaIndicador],
  template: `
    <section class="portada" [class.sola]="!canton().conDatos || todoFalla()">
      <div class="dicho">
        <app-encabezado-pagina [titulo]="frase().titulo" [sobretitulo]="subtitulo()" [simulado]="true" />
        <app-nota-parroquia />
        @if (canton().conDatos && todoFalla()) {
          <app-estado-error mensaje="No hay conexión con los datos. Revisa tu conexión y vuelve a intentar." (reintentar)="reintentarTodo()" />
        } @else if (canton().conDatos) {
          @if (numeroSemana()) {
            <p class="que-es">Un foco es una ovitrampa con huevos.@if (deMas(); as d) {&ngsp;<span class="de-mas">{{ d.antes }} <strong>{{ d.total }}</strong>: se {{ d.cuantas === 1 ? 'suma 1 ovitrampa registrada' : 'suman ' + d.cuantas + ' ovitrampas registradas' }} por el equipo en {{ d.donde }}.</span>}</p>
          }
          @if (frase().donde; as d) {
            <p class="donde">{{ d.texto }}</p>
            <p class="acciones">
              <a class="principal" routerLink="/mapa" [queryParams]="semanaDelMapa()" (click)="irA(d.canton)"><app-icono nombre="mapa" /> {{ d.boton }}</a>
            </p>
          }
        } @else {
          <app-estado-vacio [titulo]="canton().nombre + ': sin datos todavía'" texto="Elige en la barra toda la provincia o un cantón con datos." />
        }
      </div>
      @if (!todoFalla()) {
        <figure>
        <app-silueta [partes]="partes()" [notas]="notas()" [elegido]="canton().id" [destacado]="frase().donde?.nombre ?? null" (elegir)="selector.elegir($event)" />
        <figcaption>
          <span>Ovitrampas leídas que tenían huevos{{ numeroSemana() ? ', semana ' + numeroSemana() : '' }}</span>
          <ul>
            @for (p of leyenda; track p.nivel) {
              <li><i [class]="'p-' + p.nivel"></i>{{ p.texto }}</li>
            }
          </ul>
        </figcaption>
      </figure>
      }
    </section>
    @if (canton().conDatos) {
      @if (!todoFalla()) {
      <div class="graficos">
        <div class="cinta">
          @for (t of tarjetas(); track t.titulo) {
            <app-tarjeta-indicador
              [llana]="true"
              [titulo]="t.titulo"
              [fuente]="t.fuente"
              [estado]="t.estado"
              [valor]="t.cifras?.valor ?? null"
              [anterior]="t.cifras?.anterior ?? null"
              [promedio]="t.cifras?.promedio ?? null"
              [enCurso]="enCurso()"
              [vacio]="t.vacio"
              [cifra]="t.cifra"
              [detalle]="t.detalle"
              (reintentar)="t.reintentar()"
            />
          }
        </div>
        @if (posteriores(); as n) {
          <p class="informativo" role="status"><app-icono nombre="info" />Aquí se cuentan solo las de la semana {{ numeroSemana() }}. Hay {{ n }} {{ n === 1 ? 'alerta urgente posterior' : 'alertas urgentes posteriores' }}; el contador de la barra cuenta las de los últimos 7 días.</p>
        }
        @let s = serie();
        <app-tarjeta-grafico class="principal" titulo="Focos y huevos por semana" fuente="ovitrampas del mapa, últimas 12 semanas" [estado]="s.estado" [descripcion]="s.descripcion" [nota]="s.nota" [tabla]="s.tabla" (reintentar)="cargarFocos()">
          <app-serie-semanal nombre="Focos" [datos]="s.focos" [eje]="false" [reposo]="s.promedio === null ? 'Pasa por una semana para ver su cifra' : 'Promedio de semanas anteriores: ' + decimal(s.promedio)" [promedio]="s.promedio" [parcial]="enCurso()" [(activa)]="semanaVista" />
          <app-serie-semanal nombre="Huevos" forma="area" [datos]="s.huevos" reposo="Elige una semana para ver sus cifras" [parcial]="enCurso()" [(activa)]="semanaVista" />
          <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
        </app-tarjeta-grafico>
        <h2 class="rotulo">Ver más</h2>
        @let v = porSeveridad();
        <app-tarjeta-grafico titulo="Alertas por severidad" fuente="alertas del sistema, todo el historial" [plegable]="true" [resumen]="v.resumen" [estado]="v.estado" [descripcion]="v.descripcion" [tabla]="v.tabla" (reintentar)="cargarSeveridades()">
          <app-barras [filas]="v.barras" />
          <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
        </app-tarjeta-grafico>
        @let b = porBarrio();
        <app-tarjeta-grafico titulo="Barrios con más focos" fuente="ovitrampas del mapa, todo el periodo" [plegable]="true" [resumen]="b.resumen" [estado]="b.estado" [descripcion]="b.descripcion" [tabla]="b.tabla" (reintentar)="cargarBarrios()">
          <app-barras [filas]="b.barras" />
          <app-estado-vacio vacio [titulo]="tituloVacio()" [texto]="textoVacio()" />
        </app-tarjeta-grafico>
      </div>
      }
      @if (parroquia()) {
        <p class="suave nota">Las tarjetas siguientes van por zona y cuentan todo el cantón {{ canton().nombre }}, no solo la parroquia.</p>
      }
      <app-operacion-semanal [hidden]="todoFalla()" />
      @if (!todoFalla()) {
        <app-lista-intervenciones />
      }
      <p class="suave nota" [hidden]="todoFalla()">Cifras por fecha de inspección. Datos preliminares, sujetos a cambios.</p>
    }
  `,
  styles: `
    :host { display: block; }
    [hidden] { display: none; }
    .portada { display: grid; grid-template-columns: minmax(0, 6fr) minmax(300px, 5fr); align-items: center; gap: var(--espacio-6) var(--espacio-7); }
    .portada.sola app-estado-vacio { align-items: flex-start; padding-left: 0; text-align: left; }
    app-encabezado-pagina { text-wrap: balance; --letra-cifra-s: var(--letra-portada); margin-bottom: var(--espacio-4); animation: llegar var(--entrada) both; }
    .que-es { max-width: 58ch; margin: 0 0 var(--espacio-4); text-wrap: pretty; animation: llegar var(--entrada) 40ms both; }
    .que-es strong { color: var(--titulo); }
    .donde { max-width: 46ch; margin: 0; color: var(--texto); font-size: var(--letra-seccion); line-height: 1.4; text-wrap: pretty; animation: llegar var(--entrada) 80ms both; }
    .acciones { margin: var(--espacio-5) 0 0; animation: llegar var(--entrada) 160ms both; }
    @keyframes llegar { from { opacity: 0; translate: 0 16px; } }
    figure { min-width: 0; margin: 0; }
    figcaption { display: flex; flex-direction: column; align-items: center; gap: var(--espacio-2); margin-top: var(--espacio-3); color: var(--suave); font-size: var(--letra-detalle); text-align: center; }
    ul { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--espacio-1) var(--espacio-4); margin: 0; padding: 0; list-style: none; }
    li { display: inline-flex; align-items: center; gap: var(--espacio-2); }
    i { width: 16px; height: 12px; }
    .p-0 { background: var(--tono-0); }
    .p-1 { background: var(--tono-1); }
    .p-2 { background: var(--tono-2); }
    .p-3 { background: var(--tono-3); }
    .p-sin { background: var(--trama); }

    /* Tres cifras en una fila, sin cajas; los focos ya están en el título */
    .cinta { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--espacio-5) 0; margin: 0 0 var(--espacio-6); padding: var(--espacio-5) 0; border-block: 1px solid var(--borde); }
    .cinta > * { padding: 0 var(--espacio-5); border-left: 1px solid var(--borde); }
    .cinta > :first-child { padding-left: 0; border-left: 0; }
    .graficos { display: block; margin-top: var(--espacio-5); }
    .rotulo { margin: var(--espacio-6) 0 var(--espacio-3); }
    .nota { margin: var(--espacio-4) 0 0; }
    .informativo { display: flex; align-items: flex-start; gap: var(--espacio-3); margin: 0 0 var(--espacio-5); color: var(--suave); }
    @media (max-width: 68.75em) { .cinta { --letra-cifra: var(--letra-cifra-s); } }
    @media (max-width: 53.75em) { .portada { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 43.75em) {
      .cinta { grid-template-columns: minmax(0, 1fr); }
      .cinta > * { padding: 0; border: 0; }
    }
  `,
})
export class Resumen {
  private readonly geolab = inject(GeolabApi);
  private readonly api = inject(AlertasApi);
  private readonly operacion = inject(OperacionApi);
  protected readonly selector = inject(Canton);
  protected readonly canton = this.selector.actual;
  private readonly parroquias = inject(Parroquias);
  protected readonly parroquia = this.parroquias.elegida;
  private readonly conteo = signal<ConteoParroquia | 'cargando' | 'error'>('cargando');
  private turnoConteo = 0;
  private readonly sinOvitrampas = computed(() => this.parroquias.activas()?.length === 0);
  /** Ovitrampas del lugar leídas en la semana mostrada. */
  private readonly leidas = computed<number | 'cargando' | 'error'>(() => {
    if (this.parroquia()) {
      const c = this.conteo();
      return typeof c === 'string' ? c : c.leidas;
    }
    const cobertura = this.cobertura();
    if (typeof cobertura === 'string') return cobertura;
    const zonas = new Set(this.zonasDelCanton());
    return cobertura.zonas.filter((z) => zonas.has(z.zona_id)).reduce((s, z) => s + z.visitadas, 0);
  });
  protected readonly leyenda = PARTES;
  /** Semana señalada en el gráfico; la comparten las dos series. */
  protected readonly semanaVista = signal<number | null>(null);
  private readonly ranking = signal<Ranking | null>(null);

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
    if (typeof f === 'string') return f;
    if (this.parroquia() && !this.parroquias.trampas()) return this.parroquias.trampasFallidas() ? 'error' : 'cargando';
    const nombres = this.parroquias.nombres();
    return f.filter((r) => delCanton(this.canton(), r.canton) && (!nombres || nombres.has(r.ovitrampa)));
  });

  /** Un cantón sin ninguna ovitrampa leída en la semana mostrada: un cero sería engañoso. */
  protected readonly sinLecturas = computed(() => {
    const [focos, semana, leidas] = [this.focos(), this.semana(), this.leidas()];
    if (this.canton().id === PROVINCIA || typeof focos === 'string') return false;
    const inicio = semana?.inicio.getTime() ?? 0;
    if (focos.some((f) => f.fecha.getTime() >= inicio && f.fecha.getTime() < inicio + SEMANA_MS)) return false;
    return typeof leidas === 'string' ? leidas === 'error' && !focos.length : !leidas;
  });

  private readonly sinFocosEnLaSemana = computed(() => {
    const [focos, semana] = [this.focos(), this.semana()];
    if (this.canton().id === PROVINCIA || typeof focos === 'string' || !semana) return false;
    const inicio = semana.inicio.getTime();
    return !focos.some((f) => f.fecha.getTime() >= inicio && f.fecha.getTime() < inicio + SEMANA_MS);
  });

  /** Un cantón con ovitrampas leídas y ningún foco: cuántas se leyeron. Si no es el caso, null. */
  private readonly sinFocos = computed(() => {
    const leidas = this.leidas();
    if (!this.sinFocosEnLaSemana() || typeof leidas === 'string') return null;
    return leidas ? `${leidas} ${leidas === 1 ? 'ovitrampa leída' : 'ovitrampas leídas'}` : null;
  });

  protected readonly tituloVacio = computed(() =>
    this.sinOvitrampas() ? 'Sin ovitrampas' : this.sinLecturas() ? 'Sin lecturas' : this.sinFocos() ? 'Sin focos esta semana' : 'Sin datos',
  );

  protected readonly textoVacio = computed(() => {
    const leidas = this.sinFocos();
    return leidas ? `${leidas}, ninguna con huevos.` : 'No hay nada que graficar en este periodo.';
  });

  private readonly semanal = viewChild(OperacionSemanal);

  /** Si no llegó nada, se dice una vez para toda la pantalla y se reintenta todo junto. */
  protected readonly todoFalla = computed(
    () => [this.todos(), this.alertas(), this.totales(), this.barrios()].every((d) => d === 'error') && !!this.semanal()?.todoFalla(),
  );

  protected reintentarTodo(): void {
    void this.cargarFocos();
    void this.cargarAlertas();
    void this.cargarSeveridades();
    void this.cargarBarrios();
    this.semanal()?.reintentarTodo();
  }

  /** Lecturas de la semana mostrada, por cantón; de ellas sale el color de la silueta. */
  protected readonly partes = computed(() => {
    const m = new Map<string, ParteCanton>();
    for (const z of this.ranking()?.zonas ?? []) {
      if (!z.parroquia) continue;
      const p = m.get(z.parroquia) ?? { leidas: 0, conHuevos: 0 };
      m.set(z.parroquia, { leidas: p.leidas + z.ovitrampas_leidas, conHuevos: p.conHuevos + z.ovitrampas_positivas });
    }
    return m;
  });

  /**
   * Los focos salen de la geobase simulada; el Mapa y la silueta cuentan además las ovitrampas que registró el equipo.
   * No se oculta ninguna: se explica la suma, solo cuando no coinciden.
   */
  private readonly sumadas = computed(() => {
    const [focos, semana] = [this.focos(), this.semana()];
    if (typeof focos === 'string' || !semana || this.parroquia()) return null;
    const delMapa = new Map<string, number>();
    for (const f of focos) {
      if (f.fecha < semana.inicio || f.fecha >= semana.fin) continue;
      const canton = f.canton ?? 'Machala';
      delMapa.set(canton, (delMapa.get(canton) ?? 0) + 1);
    }
    const otras = [...this.partes()]
      .filter(([nombre]) => delCanton(this.canton(), nombre))
      .map(([nombre, p]) => ({ nombre, n: p.conHuevos - (delMapa.get(nombre) ?? 0) }))
      .filter((c) => c.n > 0);
    return otras.length ? { otras, delMapa, semana } : null;
  });

  /** Lo mismo junto a la cifra del cantón señalado: «los 15 focos y 1 que registró el equipo». */
  protected readonly notas = computed(() => {
    const s = this.sumadas();
    const focos = (n: number) => (n === 0 ? 'ningún foco' : n === 1 ? '1 foco' : `${n} focos`);
    return new Map((s?.otras ?? []).map((c) => [c.nombre, `${focos(s!.delMapa.get(c.nombre) ?? 0)} y ${c.n} que registró el equipo`]));
  });

  protected readonly deMas = computed(() => {
    const s = this.sumadas();
    if (!s) return null;
    const { otras, delMapa, semana } = s;
    const delMapaSolo = [...delMapa].filter(([nombre]) => delCanton(this.canton(), nombre)).reduce((s, [, n]) => s + n, 0);
    const cuantas = otras.reduce((s, c) => s + c.n, 0);
    // El Mapa abre en los últimos 7 días: solo el sábado son los mismos que los de la semana
    const mismosDias = Date.now() < semana.fin.getTime() && Date.now() >= semana.fin.getTime() - 86_400_000;
    return { antes: mismosDias ? 'En el Mapa aparecen' : 'En el Mapa, al ver esta misma semana, aparecen', total: delMapaSolo + cuantas, donde: new Intl.ListFormat('es').format(otras.map((c) => c.nombre)), cuantas };
  });

  /** A media semana todavía faltan lecturas: compararla con una completa engaña. */
  protected readonly enCurso = computed(() => (this.semana()?.fin.getTime() ?? 0) > Date.now());
  /** El mapa se abre en esta misma semana, para que diga las mismas cifras. */
  protected readonly semanaDelMapa = computed(() => {
    const s = this.semana();
    return s ? { semana: s.inicio.toISOString().slice(0, 10) } : null;
  });

  /** Lo que pasa, en una frase, y dónde ir primero. */
  protected readonly frase = computed(() => {
    const [focos, semana, canton] = [this.focos(), this.semana(), this.canton()];
    const lugar = canton.id === PROVINCIA ? 'El\u00a0Oro' : (this.parroquia()?.etiqueta ?? canton.nombre);
    const sin = (titulo: string) => ({ titulo, donde: null });
    if (!canton.conDatos) return sin(canton.nombre);
    if (typeof focos === 'string') return sin(focos === 'cargando' ? 'Leyendo la última semana…' : 'No se pudo leer la última semana');
    if (!semana) return sin('Todavía no hay lecturas');
    if (this.sinOvitrampas()) return sin(`${lugar}: sin ovitrampas`);
    if (this.sinLecturas()) return sin(`${lugar}: sin lecturas en la semana ${semana.semana}`);
    const c = comparar(focos, semana.inicio.getTime(), (l) => l.length);
    if (!c.valor) return sin(this.sinFocos() ? `${lugar}: ningún foco en la semana ${semana.semana}` : `${lugar}: sin focos registrados en la semana ${semana.semana}`);
    const d = c.anterior === null ? 0 : c.valor - c.anterior;
    const enCurso = this.enCurso();
    const cierre = enCurso && c.anterior !== null ? ` La semana anterior cerró con ${c.anterior} ${c.anterior === 1 ? 'foco' : 'focos'}${canton.id === PROVINCIA ? ' en la provincia' : ''}.` : '';
    const cambio = enCurso ? ' hasta\u00a0hoy' : c.anterior === null ? '' : d ? `, ${Math.abs(d)}\u00a0${d > 0 ? 'más' : 'menos'} que la anterior` : ', igual que la anterior';
    const primero = lugarPrincipal(focos.filter((f) => f.fecha.getTime() >= semana.inicio.getTime() && f.fecha.getTime() < semana.fin.getTime()));
    const cifras = primero && `${primero.focos} ${primero.focos === 1 ? 'foco' : 'focos'} y ${entero.format(primero.huevos)} huevos`;
    return {
      titulo: `${c.valor}\u00a0${c.valor === 1 ? 'foco' : 'focos'} en ${lugar}${cambio}`,
      donde: !primero ? null : canton.id === PROVINCIA
        ? { nombre: primero.canton, canton: primero.canton, texto: `${primero.canton} es donde más huevos se encontraron: ${cifras}. Empieza por ahí.${cierre}`, boton: `Ver ${primero.canton} en el mapa` }
        : { nombre: canton.nombre, canton: canton.nombre, texto: `Suman ${entero.format(primero.huevos)} huevos. El mapa ordena las ovitrampas por dónde conviene ir primero.${cierre}`, boton: 'Ver qué ovitrampas atender' },
    };
  });

  protected readonly decimal = (n: number) => porcentaje.format(n);

  protected irA(nombre: string): void {
    const c = CANTONES.find((x) => x.nombre === nombre);
    if (c) this.selector.elegir(c.id);
  }

  /** Sigue la semana elegida en la tarjeta de cobertura de abajo y usa sus mismos datos. */
  private readonly tarjetaCobertura = computed(() => {
    if (this.parroquia()) {
      const [k, s] = [this.conteo(), this.semana()];
      const hay = typeof k !== 'string' && k.ovitrampas > 0;
      return {
        titulo: 'Cobertura de ovitrampas',
        fuente: 'ovitrampas activas y sus inspecciones',
        estado: (typeof k === 'string' ? k : hay ? 'ok' : 'vacio') as EstadoDatos,
        cifras: null,
        cifra: hay ? `${k.leidas} de ${k.ovitrampas}` : null,
        detalle: hay ? `${porcentaje.format((k.leidas / k.ovitrampas) * 100)} % visitadas en la semana ${s?.semana}` : '',
        vacio: 'Sin ovitrampas',
        reintentar: () => void this.cargarConteo(),
      };
    }
    const c = this.semanal()?.resumenCobertura();
    const total = c?.estado === 'ok' ? c.total : null;
    return {
      titulo: 'Cobertura de ovitrampas',
      fuente: 'ovitrampas activas y sus inspecciones',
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
    return s ? `${dias(s.inicio, s.fin)} · Semana epidemiológica ${s.semana} · Último foco: ${fecha.format(s.ultima)}` : 'Indicadores semanales';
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
    const porSaber = this.sinFocosEnLaSemana() && this.leidas() === 'cargando';
    const vacio = this.sinOvitrampas() ? 'Sin ovitrampas' : sinLecturas ? 'Sin lecturas' : 'Sin datos en este periodo.';
    const estado = (datos: unknown[] | string): EstadoDatos =>
      typeof datos === 'string' ? (datos as EstadoDatos) : inicio === undefined || sinLecturas ? 'vacio' : 'ok';
    const geobase = (titulo: string, medir: (l: Registro[]) => number) => ({
      titulo,
      fuente: 'ovitrampas del mapa',
      estado: porSaber ? ('cargando' as EstadoDatos) : sinFocos ? ('vacio' as EstadoDatos) : estado(focos),
      cifras: typeof focos !== 'string' && inicio !== undefined ? comparar(focos, inicio, medir) : null,
      cifra: null,
      detalle: '',
      vacio: sinFocos ? `Sin focos esta semana · ${sinFocos}` : vacio,
      reintentar: () => void this.cargarFocos(),
    });
    return [
      geobase('Huevos', (l) => l.reduce((s, r) => s + r.huevos, 0)),
      this.tarjetaCobertura(),
      {
        titulo: 'Alertas críticas y altas',
        fuente: 'alertas, por fecha de la inspección',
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
      descripcion = `En las últimas ${semanas.length} semanas hubo ${total} focos. La semana con más fue la S${alta.semana}, con ${alta.focos}.`;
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
      if (hastaHoy === total) nota = `No hay focos registrados antes de la semana ${semanas[primera].semana}.`;
    }
    return {
      estado,
      descripcion,
      nota,
      promedio: typeof focos !== 'string' && semana ? comparar(focos, semana.inicio.getTime(), (l) => l.length).promedio : null,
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
      resumen: total ? `${total} en total desde el inicio, ${lista[0].valor} ${lista[0].valor === 1 ? 'crítica' : 'críticas'}` : this.tituloVacio(),
      descripcion: `${total} alertas en total: ${lista.map((x) => `${x.valor} ${NOMBRES[x.severidad][1]}`).join(', ')}.`,
      barras: lista,
      tabla: { columnas: ['Severidad', 'Alertas'], filas: lista.map((x) => [x.nombre, x.valor]) },
    };
  });

  protected readonly porBarrio = computed(() => {
    const barrios = this.barrios();
    const focos = this.focos();
    // En una parroquia se cuentan solo sus ovitrampas: un barrio puede cruzar el límite
    const suyos = this.parroquia() && typeof barrios !== 'string' && typeof focos !== 'string'
      ? barrios.map((b) => ({ ...b, focos: focos.filter((f) => f.barrio === b.barrio_id).length })).filter((b) => b.focos)
      : barrios;
    const lista = typeof suyos === 'string' ? [] : topBarrios(suyos.filter((b) => delCanton(this.canton(), b.canton)), BARRIOS);
    const estado: EstadoDatos = typeof barrios === 'string' ? barrios : this.parroquia() && typeof focos === 'string' ? focos : lista.length ? 'ok' : 'vacio';
    return {
      estado,
      resumen: lista.length ? `${lista[0].nombre}, ${lista[0].valor} ${lista[0].valor === 1 ? 'foco' : 'focos'} en todo el periodo` : this.tituloVacio(),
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
      const [parroquia, trampas, fallo] = [this.parroquia(), this.parroquias.trampas(), this.parroquias.trampasFallidas()];
      untracked(() => {
        if (parroquia) return void this.cargarAlertasDeParroquia(trampas && filtroAlertas(trampas), trampas ? zonasDe(trampas) : [], fallo);
        void this.cargarAlertas();
        void this.cargarSeveridades();
      });
    });
    effect(() => {
      const semana = this.semana();
      if (!semana) return;
      const id = `${semana.anio}-${String(semana.semana).padStart(2, '0')}`;
      // Solo colorea la silueta: si falla, los cantones quedan como «sin datos»
      this.operacion.ranking(id).then((r) => this.ranking.set(r), () => this.ranking.set(null));
    });
    effect(() => {
      const [canton, semana] = [this.canton(), this.semana()];
      const parroquia = this.parroquia();
      if (canton.id === PROVINCIA || !canton.conDatos || !semana) return;
      if (parroquia) return untracked(() => void this.cargarConteo());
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

  private async cargarConteo(): Promise<void> {
    const [p, s, turno] = [this.parroquia(), this.semana(), ++this.turnoConteo];
    if (!p || !s) return;
    this.conteo.set('cargando');
    try {
      const c = await this.parroquias.conteo(p.codigo, s.inicio, s.fin);
      if (turno === this.turnoConteo) this.conteo.set(c);
    } catch {
      if (turno === this.turnoConteo) this.conteo.set('error');
    }
  }

  /** La API filtra por zona y una zona puede cruzar dos parroquias: se piden todas y se separan aquí. */
  private async cargarAlertasDeParroquia(esSuya: ((a: Alerta) => boolean) | null, zonas: string[], fallo: boolean): Promise<void> {
    const [a, t] = [++this.turnoAlertas, ++this.turnoTotales];
    const vigente = () => a === this.turnoAlertas && t === this.turnoTotales;
    const poner = (e: 'cargando' | 'error') => {
      this.alertas.set(e);
      this.totales.set(e);
    };
    poner(!esSuya && fallo ? 'error' : 'cargando');
    if (!esSuya) return;
    try {
      const listas = await Promise.all(SEVERIDADES.map((s) => (zonas.length ? this.todasLasAlertas(s, zonas.join(',')) : [])));
      if (!vigente()) return;
      const suyas = listas.map((l) => l.filter(esSuya));
      this.totales.set(suyas.map((l) => l.length));
      this.alertas.set(SEVERIDADES.flatMap((s, i) => (s === 'CRITICA' || s === 'ALTA' ? suyas[i] : [])).map((x) => ({ fecha: new Date(x.ocurrida_en) })));
    } catch {
      if (vigente()) poner('error');
    }
  }

  private async todasLasAlertas(severidad: SeveridadAlerta, zona_id: string): Promise<Alerta[]> {
    const lista = new Map<string, Alerta>();
    for (let pagina = 1, total = 1; (pagina - 1) * MAXIMO_ALERTAS < total; pagina++) {
      const r = await this.api.listar({ severidad, zona_id, pagina, tamano: MAXIMO_ALERTAS });
      total = r.total;
      for (const a of r.items) lista.set(a.id, a);
    }
    return [...lista.values()];
  }

  /** Con una parroquia, las alertas dependen de saber cuáles son sus ovitrampas. */
  private reintentarParroquia(): void {
    const t = this.parroquias.trampas();
    if (t) void this.cargarAlertasDeParroquia(filtroAlertas(t), zonasDe(t), false);
    else void this.parroquias.cargarTrampas();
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
    if (this.parroquia()) return this.reintentarParroquia();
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
    if (this.parroquias.trampasFallidas()) void this.parroquias.cargarTrampas();
    this.todos.set('cargando');
    try {
      const g = await this.geolab.focos();
      this.todos.set(
        g.features.map((f) => ({
          fecha: new Date(f.properties.fecha!),
          huevos: f.properties.huevos ?? 0,
          ovitrampa: f.properties.ovitrampa_id ?? f.id,
          canton: f.properties.canton,
          barrio: f.properties.barrio_id,
        })),
      );
    } catch {
      this.todos.set('error');
    }
  }

  private async cargarAlertas(): Promise<void> {
    if (this.parroquia()) return this.reintentarParroquia();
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
