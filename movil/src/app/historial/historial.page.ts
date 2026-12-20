import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import {
  IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonSkeletonText, IonTitle, IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { searchOutline, warning } from 'ionicons/icons';
import { Demo } from '../core/demo/demo';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { mensajeError } from '../core/mensajes';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { coincideCodigo } from '../ruta/progreso';
import { ApiHistorial, InspeccionPropia, MisNumeros } from './api-historial';

/** Mis inspecciones aceptadas por el servidor y mis conteos. Solo datos agregados, nada clínico. */
@Component({
  selector: 'app-historial',
  imports: [
    Aviso, EtiquetaSimulado, RotuloDemo, DatePipe, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonInput, IonSkeletonText, IonTitle, IonToolbar,
  ],
  styles: `
    h2 { margin: var(--espacio-5) 0 var(--espacio-2); font-size: var(--letra-subtitulo); }
    app-rotulo-demo + h2 { margin-top: 0; }
    dl { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--espacio-4); margin: 0; text-align: center; }
    dt { font-size: var(--letra-texto); color: var(--texto-suave); }
    dd { margin: 0; font-size: var(--letra-cifra-s); font-weight: 700; }
    ul { display: grid; gap: var(--espacio-2); margin: var(--espacio-4) 0 0; padding: 0; list-style: none; }
    h3 { margin: 0; font-size: var(--letra-subtitulo); overflow-wrap: anywhere; }
    li p { margin: var(--espacio-1) 0 0; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/pendientes" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Historial</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="vt-pagina">
        <app-rotulo-demo />
        <h2>Mis números</h2>
        @if (numeros(); as n) {
          <section class="vt-tarjeta">
            <dl>
              <div><dt>Hoy</dt><dd>{{ n.hoy }}</dd></div>
              <div><dt>Esta semana</dt><dd>{{ n.semana }}</dd></div>
              <div><dt>En total</dt><dd>{{ n.total }}</dd></div>
              <div><dt>Con huevos</dt><dd>{{ n.positivas }}</dd></div>
              <div><dt>Huevos contados</dt><dd>{{ n.huevos }}</dd></div>
            </dl>
          </section>
        } @else if (cargando()) {
          <div class="vt-tarjeta" aria-label="Cargando"><ion-skeleton-text [animated]="true" style="height: 16px" /></div>
        }

        <h2>Mis inspecciones</h2>
        <ion-input
          class="vt-buscar"
          label="Código de trampa"
          labelPlacement="stacked"
          fill="outline"
          autocapitalize="characters"
          placeholder="Ej. OV-01"
          [value]="codigo()"
          (ionInput)="codigo.set($any($event).detail.value ?? '')"
        >
          <ion-icon slot="start" name="search-outline" aria-hidden="true" />
        </ion-input>
        <ul>
          @for (i of visibles(); track i.id) {
            <li class="vt-tarjeta">
              <h3>{{ i.nombre }}</h3>
              <p class="vt-suave">{{ i.timestamp | date: 'dd/MM/yyyy HH:mm' }}</p>
              <p>{{ i.detalle }}</p>
              @if (demo.datos()) {
                <p><app-etiqueta-simulado /></p>
              }
            </li>
          } @empty {
            @if (!cargando() && !error()) {
              <li class="vt-suave">{{ codigo() ? 'Ninguna con ese código.' : 'Todavía no hay inspecciones aceptadas.' }}</li>
            }
          }
        </ul>
        @if ((numeros()?.total ?? 0) > lista().length && lista().length) {
          <p class="vt-suave">Se muestran las {{ lista().length }} más recientes.</p>
        }
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" accion="Reintentar" (actuar)="cargar()" /> }
      </div>
    </ion-content>
  `,
})
export class HistorialPage {
  private readonly api = inject(ApiHistorial);
  private readonly trampas = inject(Trampas);
  readonly demo = inject(Demo);

  constructor() {
    addIcons({ searchOutline, warning });
  }

  readonly numeros = signal<MisNumeros | null>(null);
  readonly lista = signal<InspeccionPropia[]>([]);
  private readonly ruta = signal<Trampa[]>([]);
  readonly codigo = signal('');
  readonly cargando = signal(true);
  readonly error = signal('');

  readonly visibles = computed(() => {
    const porId = new Map(this.ruta().map((t) => [t.objeto_id, t]));
    return this.lista()
      .map((i) => {
        const trampa = { objeto_id: i.objeto_id, nombre: porId.get(i.objeto_id)?.nombre };
        const { estado, huevos } = i.formulario;
        return {
          ...i,
          trampa,
          nombre: nombreTrampa(trampa),
          detalle: `${estado === 'CON_AGUA' ? 'Con agua' : 'Seca'} · ${huevos} ${huevos === 1 ? 'huevo' : 'huevos'}`,
        };
      })
      .filter((i) => coincideCodigo(i.trampa, this.codigo()));
  });

  async ionViewWillEnter(): Promise<void> {
    await this.cargar();
  }

  async cargar(): Promise<void> {
    this.error.set('');
    this.cargando.set(true);
    try {
      this.ruta.set(await this.trampas.conocidas());
      const [lista, numeros] = await Promise.all([this.api.lista(), this.api.numeros()]);
      this.lista.set(lista);
      this.numeros.set(numeros);
    } catch (e) {
      this.error.set('El historial necesita conexión. ' + mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }
}
