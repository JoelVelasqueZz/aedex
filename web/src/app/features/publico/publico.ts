import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Config } from '../../core/config';
import { SerieSemanal } from '../../ui/graficos/serie-semanal';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Logo } from '../../ui/logo';
import { BotonInstalar } from '../instalar/boton-instalar';
import { PieDemo } from '../../ui/pie-demo';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import type { EstadoDatos } from '../../ui/tarjeta-indicador';
import { MapaPublicoVista } from './mapa-publico';
import { NivelPublico, PublicoApi, TendenciaPublica } from './publico-api';

const dia = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaSinAnio = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** Del domingo en que empieza la primera semana al sábado en que acaba la última. */
const periodo = (primera: string, ultima: string) => {
  const desde = new Date(`${primera}T00:00:00Z`);
  const hasta = new Date(new Date(`${ultima}T00:00:00Z`).getTime() + 6 * 86_400_000);
  const mismoAnio = desde.getUTCFullYear() === hasta.getUTCFullYear();
  return `Del ${(mismoAnio ? diaSinAnio : dia).format(desde)} al ${dia.format(hasta)}`;
};
/** «del 6 al 12 de diciembre»: las fechas de una semana, sin su número. */
const enSemana = (inicio: string) => {
  const [a, b] = [0, 6].map((dias) => diaSinAnio.format(new Date(Date.parse(`${inicio}T00:00:00Z`) + dias * 86_400_000)));
  return `del ${a.split(' de ')[1] === b.split(' de ')[1] ? a.split(' de ')[0] : a} al ${b}`;
};

/** Las mismas frases que la app (movil/src/app/ui/semaforo.ts). */
const FRASES: Record<string, string> = {
  VERDE: 'Los casos de dengue son los de siempre',
  AMARILLO: 'Hay más casos de dengue de lo normal',
  NARANJA: 'Hay bastantes más casos de dengue de lo normal',
  ROJO: 'Hay muchos más casos de dengue de lo normal',
};

/** Los mismos consejos que la app (movil/src/app/ciudadano/prevencion.page.ts). */
const CONSEJOS = [
  'Tapa bien los tanques y lava sus paredes con cepillo.',
  'Vacía floreros, platos de macetas y bebederos.',
  'Guarda bajo techo botellas, baldes y llantas, o desecha lo que no uses.',
  'Usa toldo al dormir y mallas en puertas y ventanas.',
];

/** La portada sin sesión: qué pasa con el dengue en El Oro, solo con datos agregados. */
@Component({
  selector: 'app-publico',
  imports: [BotonInstalar, EstadoVacio, Logo, MapaPublicoVista, PieDemo, RouterLink, SerieSemanal, TarjetaGrafico],
  template: `
    <header>
      <p class="marca"><app-logo />AEDEX</p>
      <nav aria-label="Accesos">
        <app-boton-instalar />
        <a class="principal" routerLink="/login">Entrar</a>
      </nav>
    </header>
    <main>
      <div class="intro">
        <h1>El dengue en El Oro</h1>
        @if (nivel(); as n) { <p class="nivel" role="status">{{ n }}</p> }
        @if (ultimo(); as u) {
          <p class="ultimo" role="status">Último dato: <strong>{{ u.casos }}</strong>, {{ u.cuando }}. @if (u.preliminar) { <span>Todavía puede cambiar.</span> }</p>
        }
        @if (situacion(); as s) {
          <details class="ver-mas">
            <summary>Ver más</summary>
            <p class="situacion">{{ s.cuando }}, <strong>{{ s.como }}: {{ s.casos }}</strong>, {{ s.frente }}</p>
          </details>
        }
      </div>
      <app-mapa-publico />
      <div class="lado">
        <app-tarjeta-grafico
          titulo="Casos de dengue por semana" [fuente]="fuente()" [estado]="estado()" [descripcion]="descripcion()" [nota]="nota()" [tabla]="tabla()" (reintentar)="cargar()"
        >
          <app-serie-semanal nombre="Casos" [datos]="barras()" [alto]="220" [eje]="false" />
          <!-- 26 números no caben: los extremos bastan y el resto se lee al señalar -->
          <p class="extremos"><span>{{ extremos().desde }}</span><span>{{ extremos().hasta }}</span></p>
          <app-estado-vacio vacio titulo="Sin datos" texto="Todavía no hay casos publicados para mostrar." />
        </app-tarjeta-grafico>
        <section class="panel" aria-labelledby="titulo-consejos">
          <h2 id="titulo-consejos">Una vez por semana, en casa</h2>
          <ul>
            @for (c of consejos; track c) { <li>{{ c }}</li> }
          </ul>
          <p>Ante síntomas, acude a un centro de salud. AEDEX no diagnostica ni reemplaza la atención médica.</p>
        </section>
      </div>
      <dl class="origen">
        <div><dt>Dato real</dt><dd>Los casos por semana de la provincia, publicados por el Ministerio de Salud Pública.</dd></div>
        <div><dt>Dato simulado</dt><dd>Las ovitrampas del mapa. Son una demostración académica: no describen lo que pasa en tu barrio.</dd></div>
      </dl>
    </main>
    <footer>
      <p>«Entrar» es para supervisión y administración.</p>
      <a routerLink="/privacidad">Privacidad</a>
      @if (appUrl) { <a [href]="appUrl">Usar la app en el navegador, sin instalar</a> }
      <app-pie-demo />
    </footer>
  `,
  styles: `
    :host { display: grid; grid-template-rows: auto 1fr auto; min-height: 100dvh; }
    header, main, footer { width: 100%; max-width: 1600px; margin: 0 auto; padding: var(--espacio-4) var(--espacio-5); }
    header { display: flex; align-items: center; justify-content: space-between; gap: var(--espacio-4); }
    .marca { display: inline-flex; align-items: center; gap: var(--espacio-3); margin: 0; color: var(--titulo); font: 600 var(--letra-seccion)/1 var(--fuente-titulo); letter-spacing: 0.02em; }
    main { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); align-items: start; gap: var(--espacio-5); padding-bottom: var(--espacio-6); }
    .intro { grid-column: 1 / -1; }
    nav { display: flex; align-items: center; gap: var(--espacio-2); }
    nav > a { flex: none; }
    h1 { margin: var(--espacio-4) 0 var(--espacio-2); font-size: var(--letra-portada); font-weight: 500; line-height: 1.08; letter-spacing: -0.03em; }
    .nivel { margin: 0 0 var(--espacio-2); color: var(--titulo); font: 600 var(--letra-cifra-s)/1.25 var(--fuente-titulo); text-wrap: balance; }
    .ultimo { margin: 0 0 var(--espacio-2); font-size: var(--letra-seccion); line-height: 1.4; }
    .ultimo span { color: var(--suave); }
    .situacion { max-width: 75ch; margin: var(--espacio-3) 0 0; line-height: 1.5; text-wrap: pretty; }
    :is(.ultimo, .situacion) strong { color: var(--titulo); }
    .origen { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-3) var(--espacio-5); grid-column: 1 / -1; margin: var(--espacio-3) 0 0; padding: var(--espacio-4) 0 0; border-top: 1px solid var(--borde); }
    dt { color: var(--titulo); font-weight: 600; }
    dd { max-width: 65ch; margin: 0; }
    .lado { display: grid; gap: var(--espacio-5); min-width: 0; }
    .extremos { display: flex; justify-content: space-between; gap: var(--espacio-4); margin: var(--espacio-2) 0 0; color: var(--suave); font-size: var(--letra-detalle); }
    .extremos > :last-child { text-align: end; }
    h2 { margin: 0 0 var(--espacio-3); font-size: var(--letra-subtitulo); }
    ul { display: grid; gap: var(--espacio-3); max-width: 60ch; margin: 0 0 var(--espacio-4); padding-inline-start: var(--espacio-5); }
    section p { margin: 0; }
    footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--espacio-2) var(--espacio-5); border-top: 1px solid var(--borde); color: var(--suave); font-size: var(--letra-detalle); }
    footer p { margin: 0; }
    footer a { display: inline-flex; align-items: center; min-height: var(--control); }
    app-pie-demo { padding: 0; }
    /* En pantallas grandes las dos columnas acaban a la misma altura y los consejos van de dos en dos */
    @media (min-width: 75em) {
      main { align-items: stretch; }
      .lado { grid-template-rows: 1fr auto; }
      ul { grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--espacio-6); max-width: none; }
    }
    @media (max-width: 58.75em) { main { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 40em) {
      header, main, footer { padding-inline: var(--espacio-4); }
      header { gap: var(--espacio-2); }
      .marca { gap: var(--espacio-2); font-size: var(--letra-subtitulo); }
      nav a.principal { padding-inline: var(--espacio-3); }
      .nivel { font-size: var(--letra-seccion); }
      .ultimo { font-size: var(--letra-subtitulo); }
      footer { flex-direction: column; align-items: flex-start; }
      .origen { grid-template-columns: minmax(0, 1fr); }
    }
  `,
})
export class Publico {
  private readonly api = inject(PublicoApi);
  protected readonly appUrl = inject(Config).valor.appUrl ?? '';
  protected readonly consejos = CONSEJOS;
  private readonly datos = signal<TendenciaPublica | null | 'error'>(null);
  private readonly semaforo = signal<NivelPublico | null>(null);
  private readonly serie = computed(() => {
    const d = this.datos();
    return d && d !== 'error' ? d : null;
  });

  protected readonly estado = computed<EstadoDatos>(() => {
    const d = this.datos();
    return d === 'error' ? 'error' : !d ? 'cargando' : d.semanas.length ? 'ok' : 'vacio';
  });
  protected readonly barras = computed(() => (this.serie()?.semanas ?? []).map((s) => ({ etiqueta: enSemana(s.inicio), valor: s.casos })));
  /** Lo primero que se lee: el dato más nuevo, aunque todavía no esté confirmado. */
  protected readonly ultimo = computed(() => {
    const s = this.serie()?.semanas.at(-1);
    if (!s) return null;
    return { casos: `${s.casos.toLocaleString('es-EC')} ${s.casos === 1 ? 'caso' : 'casos'}`, cuando: enSemana(s.inicio), preliminar: s.preliminar };
  });
  /** Si no habla de la misma semana que el último dato, dice de cuál. Sin nivel reciente no se dice nada. */
  protected readonly nivel = computed(() => {
    const { nivel = '', fechaInicio } = this.semaforo() ?? {};
    if (!FRASES[nivel] || !fechaInicio) return '';
    return this.serie()?.semanas.at(-1)?.inicio === fechaInicio ? FRASES[nivel] : `${FRASES[nivel]}, ${enSemana(fechaInicio)}`;
  });
  /** Solo semanas confirmadas, con sus fechas y en pasado: van con atraso y no hablan de hoy. El corte de 10 % es el mismo de la app. */
  protected readonly situacion = computed(() => {
    const { comparacion: c, semanas } = this.serie() ?? {};
    const inicio = (semana?: string) => semanas?.find((s) => s.semana === semana)?.inicio;
    const [desde, ultima] = [inicio(c?.semanas.at(0)), inicio(c?.semanas.at(-1))];
    if (!c || !desde || !ultima) return null;
    const como = c.porcentaje > 10 ? 'iban en aumento' : c.porcentaje < -10 ? 'iban a la baja' : 'se mantenían estables';
    return {
      cuando: periodo(desde, ultima),
      como: `los casos ${como}`,
      casos: c.casos.toLocaleString('es-EC'),
      frente: `frente a ${c.casosPeriodoAnterior.toLocaleString('es-EC')} en las 4 semanas anteriores. Es lo último confirmado.`,
    };
  });
  /** Con su fecha: el número de semana solo no le dice nada a quien no trabaja en salud. */
  protected readonly extremos = computed(() => {
    const s = this.serie()?.semanas ?? [];
    const de = (x?: { semana: string; inicio: string }) => (x ? enSemana(x.inicio).replace('del', 'Del') : '');
    return { desde: de(s.at(0)), hasta: s.length > 1 ? de(s.at(-1)) : '' };
  });
  protected readonly descripcion = computed(() => {
    const d = this.serie();
    return d?.fechaCorte ? `Dato real de toda la provincia, hasta el ${dia.format(new Date(`${d.fechaCorte}T00:00:00Z`))}.` : '';
  });
  /** Las que faltan por confirmar son siempre las últimas; si no fuera así, la tabla dice cuáles son. */
  protected readonly nota = computed(() => {
    const semanas = this.serie()?.semanas ?? [];
    const i = semanas.findIndex((s) => s.preliminar);
    if (i < 0) return '';
    if (!semanas.slice(i).every((s) => s.preliminar)) return 'Algunos datos pueden cambiar: la tabla dice cuáles.';
    return `Desde el ${diaSinAnio.format(new Date(`${semanas[i].inicio}T00:00:00Z`))}, los datos pueden cambiar.`;
  });
  protected readonly fuente = computed(() => this.serie()?.fuentes.join('; ') || 'Ministerio de Salud Pública del Ecuador');
  protected readonly tabla = computed(() => ({
    columnas: ['Semana', 'Casos', 'Estado'],
    filas: (this.serie()?.semanas ?? []).map((s) => [s.semana, s.casos, s.preliminar ? 'Preliminar' : 'Confirmada']).reverse(),
  }));

  constructor() {
    void this.cargar();
    // Es un apoyo: si no llega, la portada se entiende igual con el último dato
    this.api.semaforo().then((s) => this.semaforo.set(s), () => {});
  }

  protected async cargar(): Promise<void> {
    this.datos.set(null);
    this.datos.set(await this.api.tendencia().catch(() => 'error' as const));
  }
}
