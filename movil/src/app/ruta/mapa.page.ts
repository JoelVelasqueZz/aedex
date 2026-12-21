import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronDown, chevronForward, chevronUp, navigateOutline } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { Sincronizador } from '../cola/sincronizador';
import { Pendiente } from '../cola/cola';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Visitas } from '../core/visitas';
import { Demo } from '../core/demo/demo';
import { CENTRO_DEMO } from '../core/demo/demo-datos';
import { Posicion, distanciaMetros } from '../core/geo';
import { mensajeError } from '../core/mensajes';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiVacio } from '../ui';
import { MapaTrampas, Marca } from './mapa-trampas';
import { distanciaLegible, estadoTrampa, tipoLegible } from './progreso';

/** Trampas de la ruta ordenadas por distancia. Funciona sin conexión con la ruta guardada. */
@Component({
  selector: 'app-mapa',
  imports: [Aviso, MapaTrampas, RotuloDemo, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiVacio],
  styles: `
    ul { display: grid; gap: var(--espacio-2); margin: 0; padding: 0; list-style: none; }
    button { display: flex; align-items: center; gap: var(--espacio-4); width: 100%; min-height: var(--tactil-principal);
      padding: var(--espacio-4); border: 1px solid var(--borde); border-radius: var(--radio-l); background: var(--superficie);
      color: var(--texto); font: 400 var(--letra-texto) var(--fuente-texto); text-align: left; }
    .datos { display: grid; gap: var(--espacio-1); flex: 1; min-width: 0; }
    strong { font-size: var(--letra-subtitulo); overflow-wrap: anywhere; }
    .distancia { display: flex; align-items: center; gap: var(--espacio-1); }
    p { margin: 0 0 var(--espacio-4); }
    .pantalla { display: flex; flex-direction: column; height: 100%; }
    .zona-mapa { display: flex; flex: 1; flex-direction: column; min-height: 50%; padding: var(--espacio-2) var(--espacio-4); }
    app-mapa-trampas { flex: 1; }
    app-rotulo-demo ::ng-deep p { margin-bottom: var(--espacio-2); }
    .panel { display: flex; flex-direction: column; min-height: 0; border-top: 1px solid var(--borde);
      border-radius: var(--radio-l) var(--radio-l) 0 0; background: var(--superficie); }
    .panel.abierto { flex: 0 1 45%; }
    .panel.solo { flex: 1; }
    .asa { justify-content: space-between; min-height: var(--tactil-principal); border: 0; font-weight: 700;
      font-size: var(--letra-subtitulo); }
    .contenido { overflow-y: auto; padding: 0 var(--espacio-4) var(--espacio-4); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra"><ion-title>Mapa</ion-title></ion-toolbar>
    </ion-header>
    <ion-content [scrollY]="false">
      <div class="pantalla">
        @if (conMapa()) {
          <div class="zona-mapa">
            <app-rotulo-demo />
            @if (visible()) {
              <app-mapa-trampas [marcas]="marcas()" [posicion]="posicion()" (elegir)="inspeccionarPorId($event)" />
            }
          </div>
        }
        <section class="panel" [class.abierto]="conMapa() && abierto()" [class.solo]="!conMapa()">
          @if (conMapa()) {
            <button type="button" class="asa" [attr.aria-expanded]="abierto()" (click)="abierto.set(!abierto())">
              Lista de trampas ({{ marcas().length }})
              <ion-icon [name]="abierto() ? 'chevron-down' : 'chevron-up'" aria-hidden="true" />
            </button>
          }
          @if (!conMapa() || abierto()) {
          <div class="contenido">
        @if (!red.conectado()) {
          <app-rotulo-demo />
          <p class="vt-suave">Sin conexión: el mapa vuelve con la señal. La lista sigue disponible.</p>
        }
        @if (ordenadas().length) {
        <p class="vt-suave">{{ posicion() ? 'De la más cercana a la más lejana.' : 'Sin tu ubicación no se pueden ordenar por distancia.' }}</p>
        }
        <ul>
          @for (i of ordenadas(); track i.trampa.objeto_id) {
            <li>
              <button type="button" (click)="inspeccionar(i.trampa)">
                <span class="datos">
                  <strong>{{ i.nombre }}</strong>
                  <span class="vt-suave">{{ i.tipo }}</span>
                  @if (i.metros !== null) {
                    <span class="distancia"><ion-icon name="navigate-outline" aria-hidden="true" />a {{ i.distancia }}</span>
                  }
                </span>
                <ion-icon class="vt-suave" name="chevron-forward" aria-hidden="true" />
              </button>
            </li>
          }
        </ul>
        @if (!ordenadas().length) {
          <ui-vacio ilustracion="sin-resultados" titulo="Todavía no hay trampas" texto="Cuando tengas trampas en tu ruta, aparecerán aquí y en el mapa." />
        }
          </div>
          }
        </section>
      </div>
      <div slot="fixed" class="vt-flotantes">
        @if (error()) { <app-aviso [texto]="error()" accion="Reintentar" (actuar)="cargar()" /> }
      </div>
    </ion-content>
  `,
})
export class MapaPage {
  private readonly trampas = inject(Trampas);
  private readonly demo = inject(Demo);
  private readonly router = inject(Router);

  private readonly lista = signal<Trampa[]>([]);
  readonly posicion = signal<Posicion | null>(null);
  readonly error = signal('');
  readonly red = inject(Red);
  /** El mapa solo existe con la pestaña a la vista: fuera de ella no pide teselas. */
  readonly visible = signal(false);
  private readonly sincronizador = inject(Sincronizador);
  private readonly visitas = inject(Visitas);
  private readonly sesion = inject(Sesion);
  private readonly visitadas = signal<ReadonlySet<string>>(new Set());
  private readonly cola = signal<Pendiente[]>([]);

  /** Plegada deja el mapa casi a pantalla completa. */
  readonly abierto = signal(false);
  readonly conMapa = computed(() => this.red.conectado() && this.marcas().length > 0);

  readonly marcas = computed<Marca[]>(() =>
    this.lista().map((t) => {
      const [lng, lat] = t.ubicacion.coordinates;
      const estado = estadoTrampa(t.objeto_id, this.visitadas(), this.cola());
      return { id: t.objeto_id, nombre: nombreTrampa(t), estado, lat, lng };
    }),
  );

  readonly ordenadas = computed(() => {
    const aqui = this.posicion();
    return this.lista()
      .map((trampa) => {
        const [lng, lat] = trampa.ubicacion.coordinates;
        const metros = aqui && distanciaMetros(aqui, { lat, lng });
        return { trampa, nombre: nombreTrampa(trampa), tipo: tipoLegible(trampa.tipo), metros, distancia: distanciaLegible(metros) };
      })
      .sort((a, b) => (a.metros ?? 0) - (b.metros ?? 0));
  });

  constructor() {
    addIcons({ chevronDown, chevronForward, chevronUp, navigateOutline });
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      untracked(() => void this.marcar());
    });
  }

  async ionViewWillEnter(): Promise<void> {
    void this.ubicar();
    await Promise.all([this.cargar(), this.marcar()]);
  }

  ionViewDidEnter(): void {
    this.visible.set(true);
  }

  ionViewDidLeave(): void {
    this.visible.set(false);
  }

  private async marcar(): Promise<void> {
    const usuario = this.sesion.usuario()?.id;
    if (!usuario) return;
    const [visitadas, cola] = await Promise.all([this.visitas.deHoy(usuario), this.sincronizador.propias()]);
    this.visitadas.set(visitadas);
    this.cola.set(cola);
  }

  inspeccionarPorId(id: string): void {
    const t = this.lista().find((x) => x.objeto_id === id);
    if (t) this.inspeccionar(t);
  }

  async cargar(): Promise<void> {
    this.error.set('');
    try {
      this.lista.set((await this.trampas.cargar()).lista);
    } catch (e) {
      this.error.set('No se pudo cargar la ruta. ' + mensajeError(e));
    }
  }

  private async ubicar(): Promise<void> {
    try {
      this.posicion.set(this.demo.datos() ? CENTRO_DEMO : await obtenerGps());
    } catch {
      this.posicion.set(null);
    }
  }

  inspeccionar(t: Trampa): void {
    void this.router.navigate(['/inspeccion', t.objeto_id], { queryParams: { canal: 'MANUAL' } });
  }
}
