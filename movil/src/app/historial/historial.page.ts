import { DatePipe } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, inject, signal } from '@angular/core';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar } from '@ionic/angular';
import { Aviso } from '../componentes/aviso';
import { Fotos } from '../componentes/fotos';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { TurnoAvisos } from '../componentes/turno-avisos';
import { mensajeError } from '../core/mensajes';
import { Nombres, Rotulo } from '../core/nombres';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { coincideCodigo } from '../ruta/progreso';
import { UiBanner, UiCampo, UiSkeleton, UiVacio } from '../ui';
import { ApiHistorial, InspeccionPropia, MisNumeros } from './api-historial';
import { fotosDeVisita } from './fotos-visita';

/** Mis inspecciones aceptadas por el servidor y mis conteos. Solo datos agregados, nada clínico. */
@Component({
  selector: 'app-historial',
  imports: [Aviso, Fotos, RotuloDemo, DatePipe, IonBackButton, IonButtons, IonContent, IonHeader, IonTitle, IonToolbar, UiBanner, UiCampo, UiSkeleton, UiVacio],
  styles: `
    h2, p, dl, dd { margin: 0; }
    .ui-pagina { gap: var(--espacio-6); }
    section { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--espacio-3); }
    h2 { font-size: var(--letra-cuerpo); font-weight: var(--peso-etiqueta); }
    dl { display: flex; flex-wrap: wrap; gap: var(--espacio-3) var(--espacio-6); }
    dl div { display: flex; flex-direction: column-reverse; gap: var(--espacio-1); }
    dt { font-size: var(--letra-detalle); color: var(--suave); }
    dd { font-family: var(--fuente-titulo); font-size: var(--letra-cifra-s); font-weight: var(--peso-titulo); line-height: 1; color: var(--titulo); }
    .ui-filas { margin: 0; }
    .ui-linea > .detalle { grid-column: 1 / -1; }
    app-fotos { margin-top: var(--espacio-2); }
    .ui-linea .dato { grid-row: 1; font-weight: var(--peso-texto); color: var(--suave); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Historial</ion-title>
      </ion-toolbar>
    </ion-header>
    @if (error() && lista().length) { <app-aviso clave="historial" [texto]="error()" accion="Reintentar" (actuar)="cargar()" /> }
    <ion-content>
      <div class="ui-pagina">
        <app-rotulo-demo />
        @if (error() && !lista().length) {
          <ui-banner tono="error" accion="Reintentar" (accionar)="cargar()">{{ error() }}</ui-banner>
        }

        @if (numeros(); as n) {
          <section>
            <h2>Mis inspecciones</h2>
            <dl>
              <div><dt>Hoy</dt><dd>{{ n.hoy }}</dd></div>
              <div><dt>Esta semana</dt><dd>{{ n.semana }}</dd></div>
              <div><dt>En total</dt><dd>{{ n.total }}</dd></div>
            </dl>
            <p class="ui-texto ui-suave">{{ n.positivas }} con huevos y {{ n.huevos }} huevos contados.</p>
          </section>
        } @else if (cargando()) {
          <div role="status" aria-label="Cargando mis números"><ui-skeleton alto="64px" /></div>
        }

        @if (cargando() && !lista().length) {
          <section role="status" aria-label="Cargando mis inspecciones"><ui-skeleton ancho="70%" /><ui-skeleton ancho="50%" /><ui-skeleton ancho="65%" /></section>
        } @else if (lista().length) {
          <section>
            <ui-campo etiqueta="Buscar por código" marcador="Ej. OV-01" [valor]="codigo()" (valorChange)="codigo.set($event)" />
            @if (visibles().length) {
              <ul class="ui-filas">
                @for (i of visibles(); track i.id) {
                  <li class="ui-linea">
                    <span class="nombre">{{ i.nombre }}</span>
                    @if (i.codigo) { <span class="detalle">{{ i.codigo }}</span> }
                    <span class="detalle">{{ i.detalle }}</span>
                    @if (i.vistas.length) { <app-fotos class="detalle" [fotos]="i.vistas" /> }
                    <span class="dato">{{ i.timestamp | date: (deEsteAnio(i.timestamp) ? 'dd/MM, HH:mm' : 'dd/MM/yyyy, HH:mm') }}</span>
                  </li>
                }
              </ul>
            } @else {
              <ui-vacio ilustracion="sin-resultados" titulo="Ninguna con ese código" texto="Revisa el código o bórralo para ver todas." />
            }
            @if ((numeros()?.total ?? 0) > lista().length) {
              <p class="ui-texto ui-suave">Se muestran las {{ lista().length }} más recientes.</p>
            }
          </section>
        } @else if (!error()) {
          <ui-vacio ilustracion="cola" titulo="Todavía no hay inspecciones" texto="Aquí aparecerán las que ya se enviaron y se aceptaron." />
        }
      </div>
    </ion-content>
  `,
})
export class HistorialPage {
  private readonly api = inject(ApiHistorial);
  private readonly trampas = inject(Trampas);
  /** El año solo se escribe cuando no es el actual. */
  protected readonly deEsteAnio = (fecha: string) => new Date(fecha).getFullYear() === new Date().getFullYear();
  private readonly nombres = inject(Nombres);
  private readonly rotular = signal<(codigo: string) => Rotulo>((nombre) => ({ nombre, codigo: '' }));
  private readonly turnoAvisos = inject(TurnoAvisos);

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
          ...this.rotular()(nombreTrampa(trampa)),
          vistas: fotosDeVisita(this.api, i),
          detalle: `${estado === 'CON_AGUA' ? 'Con agua' : 'Seca'}, ${huevos} ${huevos === 1 ? 'huevo' : 'huevos'}`,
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
      const rotular = await this.nombres.leer();
      this.rotular.set(rotular);
      this.ruta.set(await this.trampas.conocidas());
      const [lista, numeros] = await Promise.all([this.api.lista(), this.api.numeros()]);
      this.lista.set(lista);
      this.numeros.set(numeros);
      this.turnoAvisos.olvidar('historial');
    } catch (e) {
      this.error.set(
        e instanceof HttpErrorResponse && e.status === 0 ? 'El historial necesita conexión.' : `No se pudo cargar el historial. ${mensajeError(e)}.`,
      );
    } finally {
      this.cargando.set(false);
    }
  }
}
