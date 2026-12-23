import { Component, computed, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { warningOutline } from 'ionicons/icons';
import { codigoError, mensajeError } from '../core/mensajes';
import { semanaDe } from '../core/semana';
import { Simulado } from '../core/simulado';
import { TEXTO_ESTADO } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiChip, UiFila, UiSkeleton, UiSparkline, UiTarjeta } from '../ui';
import { ApiRevision } from './api-revision';
import { ESTADOS, PuntoIpo, ResumenRevision, ipoProvincial, nombreTipoRevision, topCantones } from './revision';
import { TIPOS_CRIADERO } from '../ciudadano/reporte';

/** Cómo va la revisión de reportes y el índice de ovitrampas de la provincia. */
@Component({
  selector: 'app-metricas',
  imports: [IonContent, IonRefresher, IonRefresherContent, UiBanner, UiBoton, UiChip, UiFila, UiSkeleton, UiSparkline, UiTarjeta],
  styles: `
    .cifras { display: grid; grid-template-columns: 1fr 1fr; gap: var(--espacio-3); }
    .cifra { display: grid; gap: var(--espacio-1); }
    .cifra .ui-cifra { font-size: var(--letra-cifra-s); }
    .linea { display: block; width: 100%; height: 64px; color: var(--acento-texto); }
    .marcas { display: flex; flex-wrap: wrap; gap: var(--espacio-2); align-items: center; }
  `,
  template: `
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refrescar($event)"><ion-refresher-content /></ion-refresher>
      <header class="ui-cabecera">
        <div>
          <h1>Métricas</h1>
          <p>Reportes y ovitrampas de El Oro</p>
        </div>
      </header>
      <div class="ui-pagina">
        @if (error()) {
          <ui-banner tono="error">
            {{ error() }}
            <button uiBoton variante="texto" type="button" (click)="cargar()">Reintentar</button>
          </ui-banner>
        }

        @if (cargando()) {
          <ui-tarjeta role="status" aria-label="Cargando métricas"><ui-skeleton ancho="40%" /><ui-skeleton alto="64px" /><ui-skeleton ancho="60%" /></ui-tarjeta>
        } @else if (resumen(); as r) {
          <ui-tarjeta titulo="Reportes de la ciudadanía">
            <div class="cifras">
              <div class="cifra"><span class="ui-cifra">{{ r.sinRevisarMasDe48h }}</span><span class="ui-texto ui-suave">sin revisar hace más de 48 h</span></div>
              <div class="cifra"><span class="ui-cifra">{{ r.ultimos7Dias }}</span><span class="ui-texto ui-suave">en los últimos 7 días</span></div>
            </div>
            @if (diarios().length > 1) {
              <div class="linea"><ui-sparkline [valores]="diarios()" etiqueta="Reportes por día, últimos 14 días" /></div>
              <p class="ui-texto ui-suave">Reportes por día, últimos 14 días.</p>
            }
          </ui-tarjeta>

          <h2 class="ui-titulo-seccion">Por estado</h2>
          <ui-tarjeta lista>
            @for (e of estados; track e) {
              <ui-fila [titulo]="textoEstado[e]" [valor]="'' + r.porEstado[e]" />
            }
          </ui-tarjeta>

          @if (cantones().length) {
            <h2 class="ui-titulo-seccion">Cantones con más reportes</h2>
            <ui-tarjeta lista>
              @for (c of cantones(); track c.canton) { <ui-fila [titulo]="c.canton" [valor]="'' + c.n" /> }
            </ui-tarjeta>
          } @else if (r.total) {
            <p class="ui-texto ui-suave">Los reportes todavía no traen el cantón: se guardará desde esta versión de la app.</p>
          }

          <h2 class="ui-titulo-seccion">Por tipo de criadero</h2>
          <ui-tarjeta lista>
            @for (t of tipos(); track t.tipo) { <ui-fila [titulo]="t.tipo" [valor]="'' + t.n" /> }
          </ui-tarjeta>
        }

        <h2 class="ui-titulo-seccion">Índice de ovitrampas</h2>
        @if (ipo(); as p) {
          <ui-tarjeta>
            <div class="marcas">
              <span class="ui-cifra">{{ ultimoIpo() }}</span>
              <span class="ui-texto ui-suave">% de ovitrampas positivas, semana {{ ultimaSemana() }}</span>
              @if (ipoSimulado() && simulado.visible()) { <ui-chip tono="aviso" icono="warning-outline">Simulado</ui-chip> }
            </div>
            @if (valoresIpo().length > 1) {
              <div class="linea"><ui-sparkline [valores]="valoresIpo()" etiqueta="Índice de positividad de ovitrampas por semana" /></div>
              <p class="ui-texto ui-suave">Últimas {{ valoresIpo().length }} semanas, toda la provincia.</p>
            }
          </ui-tarjeta>
        } @else if (!cargando()) {
          <p class="ui-texto ui-suave">Todavía no hay lecturas de ovitrampas en las últimas semanas.</p>
        }
      </div>
    </ion-content>
  `,
})
export class MetricasPage {
  private readonly api = inject(ApiRevision);
  readonly estados = ESTADOS;
  readonly textoEstado = TEXTO_ESTADO;
  readonly resumen = signal<ResumenRevision | null>(null);
  private readonly puntos = signal<PuntoIpo[]>([]);
  readonly simulado = inject(Simulado);
  readonly ipoSimulado = signal(false);
  readonly cargando = signal(true);
  readonly error = signal('');

  readonly diarios = computed(() => this.resumen()?.porDia.map((d) => d.n) ?? []);
  readonly cantones = computed(() => topCantones(this.resumen()?.porCanton ?? {}));
  readonly tipos = computed(() =>
    TIPOS_CRIADERO.map((t) => ({ tipo: nombreTipoRevision(t.valor), n: this.resumen()?.porTipo[t.valor] ?? 0 })).sort((a, b) => b.n - a.n),
  );
  readonly ipo = computed(() => (this.puntos().some((p) => p.ipo !== null) ? this.puntos() : null));
  readonly valoresIpo = computed(() => this.puntos().filter((p) => p.ipo !== null).map((p) => p.ipo as number));
  readonly ultimoIpo = computed(() => {
    const v = this.valoresIpo();
    return v.length ? String(v[v.length - 1]).replace('.', ',') : '–';
  });
  readonly ultimaSemana = computed(() => this.puntos().filter((p) => p.ipo !== null).at(-1)?.semana.split('-')[1] ?? '');

  constructor() {
    addIcons({ warningOutline });
  }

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
    else this.error.set(`${mensajeError(resumen.reason)} (${codigoError(resumen.reason)})`);
    if (filas.status === 'fulfilled') {
      const r = ipoProvincial(filas.value);
      this.puntos.set(r.puntos);
      this.ipoSimulado.set(r.simulado);
    }
    this.cargando.set(false);
  }
}
