import { DatePipe } from '@angular/common';
import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ActionSheetController, IonContent, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { imageOutline, timeOutline, warning } from 'ionicons/icons';
import { CANTONES, Canton } from '../core/canton';
import { TIPOS_CRIADERO, TipoCriadero } from '../ciudadano/reporte';
import { UiBanner, UiBoton, UiChip, UiSegmentos, UiSkeleton, UiTarjeta, UiVacio, type OpcionSegmento } from '../ui';
import { Preferencias } from '../core/preferencias';
import { Bandeja } from './bandeja';
import { ReporteRevision, atrasado, nombreTipoRevision, textoEspera, textoEstado } from './revision';

const SEGMENTOS: OpcionSegmento[] = [
  { valor: 'RECIBIDO', etiqueta: 'Nuevos' },
  { valor: 'EN_REVISION', etiqueta: 'En revisión' },
  { valor: 'POR_CORREGIR', etiqueta: 'Por corregir' },
  { valor: '', etiqueta: 'Todos' },
];

const TONO = { RECIBIDO: 'neutro', EN_REVISION: 'acento', POR_CORREGIR: 'aviso', ATENDIDO: 'ok', DESCARTADO: 'neutro' } as const;

/** Bandeja de reportes ciudadanos para supervisión y administración. */
@Component({
  selector: 'app-revision',
  imports: [DatePipe, IonContent, IonRefresher, IonRefresherContent, UiBanner, UiBoton, UiChip, UiSegmentos, UiSkeleton, UiTarjeta, UiVacio],
  styles: `
    .lista { display: grid; gap: var(--espacio-3); margin: 0; padding: 0; list-style: none; }
    .reporte { display: grid; gap: var(--espacio-2); width: 100%; padding: 0; border: 0; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer; }
    .nombre { margin: 0; font-size: var(--letra-subtitulo); font-weight: var(--peso-etiqueta); color: var(--titulo); }
    .marcas { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
    .filtros { display: grid; grid-template-columns: 1fr 1fr; gap: var(--espacio-2); }
  `,
  template: `
    <ion-content>
      <ion-refresher slot="fixed" (ionRefresh)="refrescar($event)"><ion-refresher-content /></ion-refresher>
      <header class="ui-cabecera">
        <div>
          <h1>Revisión</h1>
          <p>Reportes de criaderos de la ciudadanía</p>
        </div>
      </header>
      <div class="ui-pagina">
        <ui-segmentos etiqueta="Estado de los reportes" [opciones]="segmentos" [valor]="bandeja.filtros().estado ?? ''" (valorChange)="cambiarEstado($any($event))" />
        <div class="filtros">
          <button uiBoton variante="suave" type="button" (click)="elegirCanton()">{{ bandeja.filtros().canton || 'Todos los cantones' }}</button>
          <button uiBoton variante="suave" type="button" (click)="elegirTipo()">{{ tipoActual() }}</button>
        </div>

        @if (bandeja.error()) {
          <ui-banner tono="error">
            {{ bandeja.error() }}
            <button uiBoton variante="texto" type="button" (click)="bandeja.cargar()">Reintentar</button>
          </ui-banner>
        }

        @if (bandeja.cargando()) {
          <ul class="lista" role="status" aria-label="Cargando reportes">
            @for (n of [1, 2, 3]; track n) {
              <li><ui-tarjeta><ui-skeleton ancho="45%" /><ui-skeleton ancho="70%" /><ui-skeleton ancho="30%" alto="32px" /></ui-tarjeta></li>
            }
          </ul>
        } @else {
          <ul class="lista">
            @for (r of bandeja.items(); track r.id) {
              <li>
                <ui-tarjeta>
                  <button type="button" class="reporte" (click)="abrir(r)" [attr.aria-label]="nombre(r) + ', ' + estado(r) + ', ' + espera(r)">
                    <p class="nombre">{{ nombre(r) }}</p>
                    <p class="ui-texto ui-suave">{{ r.canton ?? 'Cantón sin dato' }} · {{ espera(r) }} · {{ r.creado_en | date: 'dd/MM HH:mm' }}</p>
                    <span class="marcas">
                      <ui-chip [tono]="tono(r)">{{ estado(r) }}</ui-chip>
                      @if (atrasado(r)) { <ui-chip tono="peligro" icono="time-outline">Más de 48 h</ui-chip> }
                      @if (r.ubicacion_aproximada) { <ui-chip tono="aviso" icono="warning">Ubicación aproximada</ui-chip> }
                      @if (r.tiene_foto) { <ui-chip icono="image-outline">Con foto</ui-chip> }
                      @if (r.simulado) { <ui-chip tono="aviso" icono="warning">Simulado</ui-chip> }
                    </span>
                  </button>
                </ui-tarjeta>
              </li>
            } @empty {
              @if (!bandeja.error()) {
                <li>
                  <ui-vacio ilustracion="sin-resultados" titulo="Nada por revisar aquí" texto="No hay reportes con estos filtros. Prueba con otro estado o cantón." />
                </li>
              }
            }
          </ul>
          @if (bandeja.siguiente()) {
            <button uiBoton variante="secundario" type="button" [disabled]="bandeja.cargandoMas()" (click)="bandeja.cargarMas()">
              {{ bandeja.cargandoMas() ? 'Cargando…' : 'Ver más' }}
            </button>
          }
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
  readonly segmentos = SEGMENTOS;
  readonly atrasado = (r: ReporteRevision) => atrasado(r, new Date());
  readonly nombre = (r: ReporteRevision) => nombreTipoRevision(r.tipo_criadero);
  readonly estado = (r: ReporteRevision) => textoEstado(r.estado);
  readonly espera = (r: ReporteRevision) => textoEspera(r.creado_en, new Date());
  readonly tono = (r: ReporteRevision) => TONO[r.estado];
  readonly tipoActual = computed(() => {
    const t = this.bandeja.filtros().tipo;
    return t ? nombreTipoRevision(t as TipoCriadero) : 'Todos los tipos';
  });

  constructor() {
    addIcons({ imageOutline, timeOutline, warning });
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
        { text: 'Todos los cantones', handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), canton: '' }) },
        ...CANTONES.map((c) => ({ text: c, handler: () => void this.bandeja.cargar({ ...this.bandeja.filtros(), canton: c as Canton }) })),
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
