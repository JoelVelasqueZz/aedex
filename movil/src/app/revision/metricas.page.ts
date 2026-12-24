import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { mensajeError, puntuar } from '../core/mensajes';
import { semanaDe } from '../core/semana';
import { TEXTO_ESTADO } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiSkeleton, UiSparkline } from '../ui';
import { ApiRevision } from './api-revision';
import { ESTADOS, PuntoIpo, ResumenRevision, ipoProvincial, nombreTipoRevision, topCantones } from './revision';
import { TIPOS_CRIADERO } from '../ciudadano/reporte';

/** Cómo va la revisión de reportes y el índice de ovitrampas de la provincia. */
@Component({
  selector: 'app-metricas',
  imports: [EtiquetaSimulado, IonContent, IonRefresher, IonRefresherContent, UiBanner, UiBoton, UiSkeleton, UiSparkline],
  styles: `
    h2, h3, p { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); }
    section { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--espacio-3); }
    h2 { font-size: var(--letra-seccion); font-weight: var(--peso-titulo); }
    h3 { font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    .cifras { display: grid; grid-template-columns: repeat(auto-fit, minmax(128px, 1fr)); gap: var(--espacio-3) var(--espacio-5); }
    .cifras .ui-cifra { font-size: var(--letra-cifra-s); }
    .cifras .ui-texto { margin-top: var(--espacio-1); }
    .grafico { display: grid; gap: var(--espacio-2); }
    .ui-filas { margin: 0; }
    .ui-linea { min-height: 48px; padding: var(--espacio-2) 0; }
    .ui-linea .nombre { font-weight: var(--peso-texto); }
  `,
  template: `
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refrescar($event)"><ion-refresher-content /></ion-refresher>
      <header class="ui-cabecera"><h1>Métricas</h1></header>
      <div class="ui-pagina">
        @if (cargando()) {
          <section role="status" aria-label="Cargando métricas"><ui-skeleton ancho="40%" /><ui-skeleton alto="64px" /><ui-skeleton ancho="60%" /></section>
        } @else {
          <section>
            @if (!error() || !sinIndice()) { <h2>Reportes de la ciudadanía</h2> }
            @if (error()) {
              <ui-banner tono="error" accion="Reintentar" (accionar)="cargar()">{{ error() }}</ui-banner>
            } @else if (resumen(); as r) {
              @if (!r.total) {
                <p class="ui-texto">Todavía no hay reportes.</p>
              } @else {
                <div class="cifras">
                  <div><p class="ui-cifra">{{ r.sinRevisarMasDe48h }}</p><p class="ui-texto ui-suave">sin revisar hace más de 48 h</p></div>
                  <div><p class="ui-cifra">{{ r.ultimos7Dias }}</p><p class="ui-texto ui-suave">en los últimos 7 días</p></div>
                </div>
                @if (diarios().length > 1) {
                  <div class="grafico">
                    <ui-sparkline [valores]="diarios()" etiqueta="Reportes por día, últimos 14 días" />
                    <p class="ui-texto ui-suave">Reportes por día, últimos 14 días. El día con más tuvo {{ maximoDiario() }}.</p>
                  </div>
                }
              }
              @if (r.anulados) { <p class="ui-texto ui-suave">Anulados por quien reportó, fuera de estas cifras: {{ r.anulados }}.</p> }
            }
          </section>

          @if (resumen(); as r) {
            @if (porEstado().length) {
              <section>
                <h3>Por estado</h3>
                <ul class="ui-filas estados">
                  @for (e of porEstado(); track e.texto) { <li class="ui-linea"><span class="nombre">{{ e.texto }}</span><span class="dato">{{ e.n }}</span></li> }
                </ul>
              </section>
            }
            @if (tipos().length) {
              <section>
                <h3>Por tipo de criadero</h3>
                <ul class="ui-filas tipos">
                  @for (t of tipos(); track t.tipo) { <li class="ui-linea"><span class="nombre">{{ t.tipo }}</span><span class="dato">{{ t.n }}</span></li> }
                </ul>
              </section>
            }
            @if (cantones().length) {
              <section>
                <h3>Cantones con más reportes</h3>
                <ul class="ui-filas">
                  @for (c of cantones(); track c.canton) { <li class="ui-linea"><span class="nombre">{{ c.canton }}</span><span class="dato">{{ c.n }}</span></li> }
                </ul>
                @if (sinCanton(); as n) { <p class="ui-texto ui-suave">{{ n === 1 ? 'Otro reporte no indica' : 'Otros ' + n + ' reportes no indican' }} su cantón.</p> }
              </section>
            } @else if (r.total) {
              <p class="ui-texto ui-suave">Los reportes recibidos no indican su cantón.</p>
            }
          }

          @if (!error() || !sinIndice()) {
          <section>
            <h2>Ovitrampas con huevos</h2>
            @if (ipo()) {
              @if (ipoSimulado()) { <app-etiqueta-simulado /> }
              <div>
                <p class="ui-cifra">{{ ultimoIpo() }} %</p>
                <p class="ui-texto ui-suave">de las leídas en la semana {{ ultimaSemana() }}</p>
              </div>
              @if (valoresIpo().length > 1) {
                <div class="grafico">
                  <ui-sparkline [valores]="valoresIpo()" etiqueta="Porcentaje de ovitrampas con huevos por semana" />
                  <p class="ui-texto ui-suave">Últimas {{ valoresIpo().length }} semanas, toda la provincia. Es el índice de positividad de ovitrampas (IPO).</p>
                </div>
              }
            } @else if (sinIndice()) {
              <p class="ui-texto">No se pudo cargar este dato.</p>
              <button uiBoton variante="secundario" type="button" (click)="cargar()">Reintentar</button>
            } @else {
              <p class="ui-texto ui-suave">Todavía no hay lecturas de ovitrampas en las últimas semanas.</p>
            }
          </section>
          }
        }
      </div>
    </ion-content>
  `,
})
export class MetricasPage {
  private readonly api = inject(ApiRevision);
  readonly resumen = signal<ResumenRevision | null>(null);
  private readonly puntos = signal<PuntoIpo[]>([]);
  readonly ipoSimulado = signal(false);
  readonly cargando = signal(true);
  readonly error = signal('');
  readonly sinIndice = signal(false);

  readonly diarios = computed(() => this.resumen()?.porDia.map((d) => d.n) ?? []);
  readonly maximoDiario = computed(() => Math.max(0, ...this.diarios()));
  /** Solo lo que tiene algo: un estado o un tipo en cero no gasta una fila. */
  readonly porEstado = computed(() => ESTADOS.map((e) => ({ texto: TEXTO_ESTADO[e], n: this.resumen()?.porEstado[e] ?? 0 })).filter((e) => e.n > 0));
  readonly cantones = computed(() => topCantones(this.resumen()?.porCanton ?? {}));
  readonly sinCanton = computed(() => this.resumen()?.porCanton['SIN_DATO'] ?? 0);
  readonly tipos = computed(() =>
    TIPOS_CRIADERO.map((t) => ({ tipo: nombreTipoRevision(t.valor), n: this.resumen()?.porTipo[t.valor] ?? 0 })).filter((t) => t.n > 0).sort((a, b) => b.n - a.n),
  );
  readonly ipo = computed(() => (this.puntos().some((p) => p.ipo !== null) ? this.puntos() : null));
  readonly valoresIpo = computed(() => this.puntos().filter((p) => p.ipo !== null).map((p) => p.ipo as number));
  readonly ultimoIpo = computed(() => {
    const v = this.valoresIpo();
    return v.length ? String(v[v.length - 1]).replace('.', ',') : '–';
  });
  readonly ultimaSemana = computed(() => this.puntos().filter((p) => p.ipo !== null).at(-1)?.semana.split('-')[1] ?? '');

  async ionViewWillEnter(): Promise<void> {
    await this.cargar();
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    await this.cargar();
    (evento.target as HTMLIonRefresherElement).complete();
  }

  async cargar(): Promise<void> {
    this.error.set('');
    this.cargando.set(true);
    const hasta = semanaDe(new Date(), -1);
    const desde = semanaDe(new Date(), -8);
    const [resumen, filas] = await Promise.allSettled([this.api.resumen(), this.api.indicadores(desde, hasta)]);
    if (resumen.status === 'fulfilled') this.resumen.set(resumen.value);
    else this.error.set(puntuar(mensajeError(resumen.reason)));
    this.sinIndice.set(filas.status === 'rejected');
    if (filas.status === 'fulfilled') {
      const r = ipoProvincial(filas.value);
      this.puntos.set(r.puntos);
      this.ipoSimulado.set(r.simulado);
    }
    this.cargando.set(false);
  }
}
