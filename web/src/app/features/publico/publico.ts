import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Config } from '../../core/config';
import { SerieSemanal } from '../../ui/graficos/serie-semanal';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Logo } from '../../ui/logo';
import { PieDemo } from '../../ui/pie-demo';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import type { EstadoDatos } from '../../ui/tarjeta-indicador';
import { MapaPublicoVista } from './mapa-publico';
import { PublicoApi, TendenciaPublica } from './publico-api';

const dia = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
const diaSinAnio = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'UTC' });
/** Del domingo en que empieza la primera semana al sábado en que acaba la última. */
const periodo = (primera: string, ultima: string) => {
  const desde = new Date(`${primera}T00:00:00Z`);
  const hasta = new Date(new Date(`${ultima}T00:00:00Z`).getTime() + 6 * 86_400_000);
  const mismoAnio = desde.getUTCFullYear() === hasta.getUTCFullYear();
  return `Del ${(mismoAnio ? diaSinAnio : dia).format(desde)} al ${dia.format(hasta)}`;
};
const numero = (semana: string) => String(Number(semana.split('-')[1]));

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
  imports: [EstadoVacio, Logo, MapaPublicoVista, PieDemo, RouterLink, SerieSemanal, TarjetaGrafico],
  template: `
    <header>
      <p class="marca"><app-logo />AEDEX</p>
      <nav aria-label="Accesos">
        @if (appUrl) { <a class="app" [href]="appUrl">Abrir la app</a> }
        @if (apkUrl) { <a class="app" [href]="apkUrl">Descargar para Android</a> }
        <a class="principal" routerLink="/login">Entrar</a>
      </nav>
    </header>
    <main>
      <div class="intro">
        <h1>El dengue en El Oro</h1>
        @if (situacion(); as s) { <p class="situacion" role="status">{{ s }}</p> }
        <dl class="origen">
          <div><dt>Dato real</dt><dd>Los casos por semana de la provincia, publicados por el Ministerio de Salud Pública.</dd></div>
          <div><dt>Dato simulado</dt><dd>Las ovitrampas del mapa. Son una demostración académica: no describen lo que pasa en tu barrio.</dd></div>
        </dl>
      </div>
      <app-mapa-publico />
      <div class="lado">
        <app-tarjeta-grafico
          titulo="Casos de dengue por semana" [fuente]="fuente()" [estado]="estado()" [descripcion]="descripcion()" [nota]="nota()" [tabla]="tabla()" (reintentar)="cargar()"
        >
          <app-serie-semanal nombre="Casos" [datos]="barras()" [alto]="180" [eje]="false" prefijo="semana " />
          <!-- 26 números no caben: los extremos bastan y el resto se lee al señalar -->
          <p class="extremos"><span>Semana {{ barras().at(0)?.etiqueta }}</span><span>Semana {{ barras().at(-1)?.etiqueta }}</span></p>
          <app-estado-vacio vacio titulo="Sin datos" texto="Todavía no hay casos publicados para mostrar." />
        </app-tarjeta-grafico>
        <section aria-labelledby="titulo-consejos">
          <h2 id="titulo-consejos">Una vez por semana, en casa</h2>
          <ul>
            @for (c of consejos; track c) { <li>{{ c }}</li> }
          </ul>
          <p>Ante síntomas, acude a un centro de salud. AEDEX no diagnostica ni reemplaza la atención médica.</p>
        </section>
      </div>
    </main>
    <footer>
      <p>«Entrar» es para supervisión y administración.@if (appUrl) { «Abrir la app» es para ciudadanía y técnicos.}</p>
      @if (apkUrl) { <p>Android avisará de que la app no viene de Play Store: es lo normal al instalarla desde aquí.</p> }
      <a routerLink="/privacidad">Privacidad</a>
      <app-pie-demo />
    </footer>
  `,
  styles: `
    :host { display: grid; grid-template-rows: auto 1fr auto; min-height: 100dvh; }
    header, main, footer { width: 100%; max-width: 1200px; margin: 0 auto; padding: var(--espacio-4) var(--espacio-5); }
    header { display: flex; align-items: center; justify-content: space-between; gap: var(--espacio-4); }
    .marca { display: inline-flex; align-items: center; gap: var(--espacio-3); margin: 0; color: var(--titulo); font: 600 var(--letra-seccion)/1 var(--fuente-titulo); letter-spacing: 0.02em; }
    main { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(0, 1fr); align-items: start; gap: var(--espacio-5); padding-bottom: var(--espacio-7); }
    .intro { grid-column: 1 / -1; }
    nav { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--espacio-4); }
    .app { display: inline-flex; align-items: center; min-height: var(--control); }
    h1 { margin: var(--espacio-4) 0 var(--espacio-2); font-size: var(--letra-portada); font-weight: 500; line-height: 1.08; letter-spacing: -0.03em; }
    .situacion { max-width: 60ch; margin: 0; font-size: var(--letra-subtitulo); }
    .origen { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--espacio-3) var(--espacio-5); margin: var(--espacio-5) 0 0; padding: var(--espacio-4) 0; border-block: 1px solid var(--borde); }
    dt { color: var(--titulo); font-weight: 600; }
    dd { margin: 0; }
    .lado { display: grid; gap: var(--espacio-5); min-width: 0; }
    .extremos { display: flex; justify-content: space-between; margin: var(--espacio-2) 0 0; color: var(--suave); font-size: var(--letra-detalle); }
    section { padding: 0 var(--espacio-2); }
    h2 { margin: 0 0 var(--espacio-2); font-size: var(--letra-subtitulo); }
    ul { display: grid; gap: var(--espacio-2); margin: 0 0 var(--espacio-4); padding-inline-start: var(--espacio-5); }
    section p { margin: 0; }
    footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--espacio-2) var(--espacio-5); border-top: 1px solid var(--borde); color: var(--suave); font-size: var(--letra-detalle); }
    footer p { margin: 0; }
    footer a { display: inline-flex; align-items: center; min-height: var(--control); }
    app-pie-demo { padding: 0; }
    @media (max-width: 58.75em) { main { grid-template-columns: minmax(0, 1fr); } }
    @media (max-width: 40em) {
      header, main, footer { padding-inline: var(--espacio-4); }
      .origen { grid-template-columns: minmax(0, 1fr); }
    }
  `,
})
export class Publico {
  private readonly api = inject(PublicoApi);
  protected readonly appUrl = inject(Config).valor.appUrl ?? '';
  protected readonly apkUrl = inject(Config).valor.apkUrl ?? '';
  protected readonly consejos = CONSEJOS;
  private readonly datos = signal<TendenciaPublica | null | 'error'>(null);
  private readonly serie = computed(() => {
    const d = this.datos();
    return d && d !== 'error' ? d : null;
  });

  protected readonly estado = computed<EstadoDatos>(() => {
    const d = this.datos();
    return d === 'error' ? 'error' : !d ? 'cargando' : d.semanas.length ? 'ok' : 'vacio';
  });
  protected readonly barras = computed(() => (this.serie()?.semanas ?? []).map((s) => ({ etiqueta: numero(s.semana), valor: s.casos })));
  /** Solo semanas confirmadas, con sus fechas y en pasado: van con atraso y no hablan de hoy. El corte de 10 % es el mismo de la app. */
  protected readonly situacion = computed(() => {
    const { comparacion: c, semanas } = this.serie() ?? {};
    const inicio = (semana?: string) => semanas?.find((s) => s.semana === semana)?.inicio;
    const [desde, ultima] = [inicio(c?.semanas.at(0)), inicio(c?.semanas.at(-1))];
    if (!c || !desde || !ultima) return '';
    const como = c.porcentaje > 10 ? 'iban en aumento' : c.porcentaje < -10 ? 'iban a la baja' : 'se mantenían estables';
    return `${periodo(desde, ultima)}, los casos ${como}: ${c.casos.toLocaleString('es-EC')}, frente a ${c.casosPeriodoAnterior.toLocaleString('es-EC')} en las 4 semanas anteriores. Es lo último confirmado.`;
  });
  protected readonly descripcion = computed(() => {
    const d = this.serie();
    return d?.fechaCorte ? `Dato real de toda la provincia, hasta el ${dia.format(new Date(`${d.fechaCorte}T00:00:00Z`))}.` : '';
  });
  protected readonly nota = computed(() => {
    const p = (this.serie()?.semanas ?? []).filter((s) => s.preliminar).map((s) => numero(s.semana));
    if (!p.length) return '';
    return p.length === 1 ? `La semana ${p[0]} es preliminar y puede cambiar.` : `Las semanas ${new Intl.ListFormat('es').format(p)} son preliminares y pueden cambiar.`;
  });
  protected readonly fuente = computed(() => this.serie()?.fuentes.join('; ') || 'Ministerio de Salud Pública del Ecuador');
  protected readonly tabla = computed(() => ({
    columnas: ['Semana', 'Casos', 'Estado'],
    filas: (this.serie()?.semanas ?? []).map((s) => [s.semana, s.casos, s.preliminar ? 'Preliminar' : 'Confirmada']).reverse(),
  }));

  constructor() {
    void this.cargar();
  }

  protected async cargar(): Promise<void> {
    this.datos.set(null);
    this.datos.set(await this.api.tendencia().catch(() => 'error' as const));
  }
}
