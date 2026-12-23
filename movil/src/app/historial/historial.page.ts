import { DatePipe } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { bugOutline, checkmarkCircleOutline, warningOutline } from 'ionicons/icons';
import { Demo } from '../core/demo/demo';
import { Aviso } from '../componentes/aviso';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { mensajeError } from '../core/mensajes';
import { Simulado } from '../core/simulado';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { coincideCodigo } from '../ruta/progreso';
import { UiCampo, UiSkeleton, UiTarjeta, UiVacio } from '../ui';
import { ApiHistorial, InspeccionPropia, MisNumeros } from './api-historial';

/** Mis inspecciones aceptadas por el servidor y mis conteos. Solo datos agregados, nada clínico. */
@Component({
  selector: 'app-historial',
  imports: [
    Aviso, EtiquetaSimulado, RotuloDemo, DatePipe, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar,
    UiCampo, UiSkeleton, UiTarjeta, UiVacio,
  ],
  styles: `
    ul { margin: 0; padding: 0; list-style: none; }
    dl { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--espacio-4); margin: 0; }
    dd { margin: 0; }
    dt { color: var(--texto-suave); font-size: var(--letra-etiqueta); }
    dd.ui-cifra { font-size: var(--letra-cifra-s); }
    li.ui-fila { align-items: flex-start; }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Historial</ion-title>
      </ion-toolbar>
    </ion-header>
    <ion-content>
      <div class="ui-pagina">
        <app-rotulo-demo />
        <h2 class="ui-titulo-seccion">Mis números</h2>
        @if (numeros(); as n) {
          <ui-tarjeta>
            <dl>
              <div><dt>Hoy</dt><dd class="ui-cifra">{{ n.hoy }}</dd></div>
              <div><dt>Esta semana</dt><dd class="ui-cifra">{{ n.semana }}</dd></div>
              <div><dt>En total</dt><dd class="ui-cifra">{{ n.total }}</dd></div>
            </dl>
            <p class="ui-texto ui-suave">{{ n.positivas }} con huevos · {{ n.huevos }} huevos contados</p>
          </ui-tarjeta>
        } @else if (cargando()) {
          <ui-tarjeta aria-label="Cargando"><ui-skeleton alto="64px" /></ui-tarjeta>
        }

        <h2 class="ui-titulo-seccion">Mis inspecciones</h2>
        <ui-campo etiqueta="Código de trampa" marcador="Ej. OV-01" [valor]="codigo()" (valorChange)="codigo.set($event)" />
        @if (cargando() && !lista().length) {
          <ui-tarjeta aria-label="Cargando"><ui-skeleton alto="48px" /><ui-skeleton alto="48px" /></ui-tarjeta>
        } @else if (visibles().length) {
          <ui-tarjeta lista>
            <ul>
              @for (i of visibles(); track i.id) {
                <li class="ui-fila">
                  <span class="ui-fila__icono"><ion-icon [name]="i.positiva ? 'bug-outline' : 'checkmark-circle-outline'" aria-hidden="true" /></span>
                  <span class="ui-fila__texto">
                    <span class="ui-fila__titulo">{{ i.nombre }}</span>
                    <span class="ui-fila__detalle">{{ i.detalle }}</span>
                    <span class="ui-fila__detalle">{{ i.timestamp | date: 'dd/MM/yyyy HH:mm' }}</span>
                    @if (demo.datos()) { <app-etiqueta-simulado /> }
                  </span>
                </li>
              }
            </ul>
          </ui-tarjeta>
        } @else if (!cargando() && !error()) {
          <ui-vacio
            [ilustracion]="codigo() ? 'sin-resultados' : 'cola'"
            [titulo]="codigo() ? 'Ninguna con ese código' : 'Todavía no hay inspecciones'"
            [texto]="codigo() ? 'Revisa el código o bórralo para ver todas.' : 'Aquí aparecerán las que el servidor acepte.'"
          />
        }
        @if ((numeros()?.total ?? 0) > lista().length && lista().length) {
          <p class="ui-suave ui-nota">Se muestran las {{ lista().length }} más recientes.</p>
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
  private readonly simulado = inject(Simulado);

  constructor() {
    addIcons({ bugOutline, checkmarkCircleOutline, warningOutline });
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
          nombre: this.simulado.codigo(nombreTrampa(trampa)),
          positiva: huevos > 0,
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
