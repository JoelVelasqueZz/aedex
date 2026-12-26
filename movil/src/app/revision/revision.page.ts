import { DatePipe, NgTemplateOutlet } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, IonContent, IonIcon, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDownOutline, timeOutline } from 'ionicons/icons';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { CANTONES, Canton } from '../core/canton';
import { Parroquias, TEXTO_CABECERA } from '../core/parroquias';
import { TIPOS_CRIADERO, TipoCriadero } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiSegmentos, UiSkeleton, UiVacio, type OpcionSegmento } from '../ui';
import { Preferencias } from '../core/preferencias';
import { Bandeja } from './bandeja';
import { ReporteRevision, atrasado, nombreTipoRevision, textoEspera, textoEstado } from './revision';

const SEGMENTOS: OpcionSegmento[] = [
  { valor: 'RECIBIDO', etiqueta: 'Recibidos' },
  { valor: 'EN_REVISION', etiqueta: 'En revisión' },
  { valor: 'POR_CORREGIR', etiqueta: 'Por corregir' },
  { valor: 'ANULADO', etiqueta: 'Anulados' },
  { valor: '', etiqueta: 'Todos' },
];

/** Bandeja de reportes ciudadanos para supervisión y administración. */
@Component({
  selector: 'app-revision',
  imports: [DatePipe, EtiquetaSimulado, IonContent, IonIcon, IonRefresher, IonRefresherContent, NgTemplateOutlet, UiBanner, UiBoton, UiSegmentos, UiSkeleton, UiVacio],
  styles: `
    h2, p { margin: 0; }
    .filtros { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--espacio-4); }
    .mas-filtros { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    .mas-filtros button { display: inline-flex; align-items: center; gap: var(--espacio-1); min-height: var(--tactil); padding: 0 var(--espacio-3); border: 0; border-radius: var(--radio-s);
      background: var(--neutro-fondo); color: var(--titulo); font: inherit; font-size: var(--letra-detalle); }
    .mas-filtros .puesto { background: var(--acento-fondo); color: var(--acento-texto); font-weight: var(--peso-etiqueta); }
    .grupo { display: flex; align-items: center; gap: var(--espacio-2); font-size: var(--letra-detalle); font-weight: var(--peso-etiqueta); color: var(--suave); }
    .grupo.urge { color: var(--peligro-texto); }
    .grupo ion-icon { font-size: var(--icono); }
    .ui-linea .dato { font-weight: var(--peso-texto); color: var(--suave); }
    .filtros ui-segmentos { min-width: 0; margin-inline: calc(-1 * var(--espacio-5)); }
    section > button { margin-top: var(--espacio-4); }
    .carga { display: grid; gap: var(--espacio-4); }
  `,
  template: `
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refrescar($event)"><ion-refresher-content /></ion-refresher>
      <header class="ui-cabecera">
        <h1>Revisión</h1>
      </header>
      <div class="ui-pagina">
        <div class="filtros">
          <ui-segmentos lineas etiqueta="Estado de los reportes" [opciones]="segmentos" [valor]="bandeja.filtros().estado ?? ''" (valorChange)="cambiarEstado($any($event))" />
          <div class="mas-filtros">
            <button type="button" [class.puesto]="bandeja.filtros().canton" (click)="elegirCanton()">{{ bandeja.filtros().canton || 'Todos los cantones' }}<ion-icon name="chevron-down-outline" aria-hidden="true" /></button>
            @if (bandeja.filtros().canton) {
              <button type="button" [class.puesto]="bandeja.filtros().parroquia" (click)="elegirParroquia()">{{ parroquias.etiqueta(bandeja.filtros().parroquia) || 'Todas las parroquias' }}<ion-icon name="chevron-down-outline" aria-hidden="true" /></button>
            }
            <button type="button" [class.puesto]="bandeja.filtros().tipo" (click)="elegirTipo()">{{ tipoActual() }}<ion-icon name="chevron-down-outline" aria-hidden="true" /></button>
          </div>
          @if (simulados()) { <app-etiqueta-simulado /> }
        </div>

        @if (bandeja.error()) {
          <ui-banner tono="error" accion="Reintentar" (accionar)="bandeja.cargar()">{{ bandeja.error() }}</ui-banner>
        }

        @if (bandeja.cargando()) {
          <div class="carga" role="status" aria-label="Cargando reportes">
            @for (n of [1, 2, 3, 4]; track n) {
              <ui-skeleton ancho="70%" /><ui-skeleton ancho="45%" />
            }
          </div>
        } @else {
          @for (g of grupos(); track g.titulo) {
            <section>
              @if (g.titulo) {
                <h2 class="grupo" [class.urge]="g.urge">@if (g.urge) { <ion-icon name="time-outline" aria-hidden="true" /> }{{ g.titulo }}</h2>
              }
              <ul class="ui-filas">
                @for (r of g.items; track r.id) {
                  <li>
                    <button type="button" class="ui-linea" (click)="abrir(r)">
                      <span class="nombre">{{ nombre(r) }}</span>
                      <span class="detalle">{{ r.canton ?? 'Cantón sin dato' }}{{ bandeja.filtros().estado ? '' : ', ' + estado(r).toLowerCase() }}{{ r.ubicacion_aproximada ? ', ubicación aproximada' : '' }}{{ r.tiene_foto ? '' : ', sin foto' }}</span>
                      <span class="dato" [attr.title]="r.creado_en | date: 'dd/MM/yyyy HH:mm'">{{ espera(r) }}</span>
                    </button>
                  </li>
                }
              </ul>
              @if (g.urge && masAntiguos()) { <ng-container [ngTemplateOutlet]="mas" [ngTemplateOutletContext]="{ texto: 'Ver más antiguos' }" /> }
            </section>
          } @empty {
            @if (!bandeja.error()) {
              <ui-vacio ilustracion="sin-resultados" titulo="Nada por revisar aquí" texto="No hay reportes con estos filtros. Prueba con otro estado o cantón." />
            }
          }
          @if (!masAntiguos()) { <ng-container [ngTemplateOutlet]="mas" [ngTemplateOutletContext]="{ texto: 'Ver más' }" /> }
          <ng-template #mas let-texto="texto">
          @if (bandeja.siguiente()) {
            <button uiBoton variante="secundario" type="button" [disabled]="bandeja.cargandoMas()" (click)="bandeja.cargarMas()">
              {{ bandeja.cargandoMas() ? 'Cargando…' : texto }}
            </button>
          }
          </ng-template>
        }
      </div>
    </ion-content>
  `,
})
export class RevisionPage {
  readonly bandeja = inject(Bandeja);
  private readonly router = inject(Router);
  private readonly hojas = inject(ActionSheetController);
  private readonly preferencias = inject(Preferencias);
  protected readonly parroquias = inject(Parroquias);
  readonly segmentos = SEGMENTOS;
  /** Lo que pide atención va delante y lo dice el título, no cada fila. */
  readonly grupos = computed(() => {
    const ahora = new Date();
    const items = this.bandeja.items();
    const urgen = items.filter((r) => atrasado(r, ahora));
    const resto = items.filter((r) => !atrasado(r, ahora));
    return [
      { titulo: 'Más de 48 h sin revisar', urge: true, items: urgen },
      { titulo: !urgen.length ? '' : this.bandeja.filtros().estado === 'RECIBIDO' ? 'Menos de 48 h' : 'Los demás', urge: false, items: resto },
    ].filter((g) => g.items.length);
  });
  /** Llegan del más nuevo al más antiguo: entre los recibidos, lo que falta por traer va con los atrasados. */
  readonly masAntiguos = computed(() => this.bandeja.filtros().estado === 'RECIBIDO' && !!this.grupos()[0]?.urge);
  readonly simulados = computed(() => this.bandeja.items().some((r) => r.simulado));
  readonly nombre = (r: ReporteRevision) => nombreTipoRevision(r.tipo_criadero);
  readonly estado = (r: ReporteRevision) => textoEstado(r.estado);
  readonly espera = (r: ReporteRevision) => textoEspera(r.creado_en, new Date());
  readonly tipoActual = computed(() => {
    const t = this.bandeja.filtros().tipo;
    return t ? nombreTipoRevision(t as TipoCriadero) : 'Todos los tipos';
  });

  constructor() {
    addIcons({ chevronDownOutline, timeOutline });
  }

  async ionViewWillEnter(): Promise<void> {
    // La primera vez de la sesión abre en el estado que la persona eligió en Más
    if (!this.bandeja.iniciada) {
      this.bandeja.iniciada = true;
      this.bandeja.filtros.set({ estado: this.preferencias.estadoBandeja() });
    }
    await this.bandeja.cargar();
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    await this.bandeja.cargar();
    (evento.target as HTMLIonRefresherElement).complete();
  }

  cambiarEstado(estado: string): void {
    void this.bandeja.cargar({ ...this.bandeja.filtros(), estado: estado as never });
  }

  async elegirCanton(): Promise<void> {
    const hoja = await this.hojas.create({
      header: 'Cantón',
      buttons: [
        { text: 'Todos los cantones', handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), canton: '', parroquia: '' }) },
        ...CANTONES.map((c) => ({ text: c, handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), canton: c as Canton, parroquia: '' }) })),
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await hoja.present();
  }

  async elegirParroquia(): Promise<void> {
    await this.parroquias.cargar();
    const { canton } = this.bandeja.filtros();
    const elegir = (parroquia: string) => () => void this.bandeja.cargar({ ...this.bandeja.filtros(), parroquia });
    const lista = this.parroquias.delCanton(canton ?? '');
    const urbanas = this.parroquias.fuentes()?.urbanas;
    const hoja = await this.hojas.create({
      header: lista.length ? `Parroquia de ${canton}` : 'No se pudieron cargar las parroquias',
      subHeader: !lista.length ? 'Conéctate y vuelve a intentar.' : urbanas ? `${TEXTO_CABECERA} Urbanas: ${urbanas.fuente}; las demás: CONALI.` : TEXTO_CABECERA,
      buttons: [
        ...(lista.length ? [{ text: 'Todas las parroquias', handler: elegir('') }] : []),
        ...lista.flatMap((p) => [{ text: p.etiqueta, handler: elegir(p.codigo) }, ...p.urbanas.map((u) => ({ text: `${u.etiqueta}, urbana`, handler: elegir(u.codigo) }))]),
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await hoja.present();
  }

  async elegirTipo(): Promise<void> {
    const hoja = await this.hojas.create({
      header: 'Tipo de criadero',
      buttons: [
        { text: 'Todos los tipos', handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), tipo: '' }) },
        ...TIPOS_CRIADERO.map((t) => ({ text: t.texto, handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), tipo: t.valor }) })),
        { text: 'Cancelar', role: 'cancel' },
      ],
    });
    await hoja.present();
  }

  abrir(r: ReporteRevision): void {
    this.bandeja.abierto.set(r);
    void this.router.navigate(['/revision', r.id]);
  }
}
