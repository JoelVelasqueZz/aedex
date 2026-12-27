import { Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar } from '@ionic/angular';
import { addIcons } from 'ionicons';
import { chevronUp } from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { TurnoAvisos } from '../componentes/turno-avisos';
import { EtiquetaSimulado } from '../componentes/etiqueta-simulado';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { Sincronizador } from '../cola/sincronizador';
import { Pendiente } from '../cola/cola';
import { Red } from '../core/red';
import { Sesion } from '../core/sesion';
import { Visitas } from '../core/visitas';
import { Demo } from '../core/demo/demo';
import { CENTRO_DEMO } from '../core/demo/demo-datos';
import { Posicion, distanciaMetros } from '../core/geo';
import { Parroquias, TEXTO_CABECERA, textoFuentes } from '../core/parroquias';
import { mensajeError } from '../core/mensajes';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { NombresZona, SIMULADO, Zonas, nombreClaro, nombreZona } from '../core/zonas';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiVacio } from '../ui';
import { FiltroParroquia } from './filtro-parroquia';
import { MapaTrampas, Marca } from './mapa-trampas';
import { distanciaLegible, estadoTrampa, tipoLegible } from './progreso';

/** Trampas de la ruta ordenadas por distancia. Funciona sin conexión con la ruta guardada. */
@Component({
  selector: 'app-mapa',
  imports: [Aviso, EtiquetaSimulado, FiltroParroquia, MapaTrampas, RotuloDemo, IonBackButton, IonButtons, IonContent, IonHeader, IonIcon, IonTitle, IonToolbar, UiVacio],
  styles: `
    p { margin: 0; }
    .contenido p { padding-bottom: var(--espacio-2); }
    .pantalla { display: flex; flex-direction: column; height: 100%; }
    .filtro { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; column-gap: var(--espacio-3); padding: var(--espacio-2) var(--espacio-5); }
    .contenido .limites { padding: var(--espacio-4) 0 0; }
    .zona-mapa { position: relative; display: flex; flex: 1; flex-direction: column; min-height: 50%; }
    .zona-mapa app-rotulo-demo { padding: var(--espacio-2) var(--espacio-5); }
    .zona-mapa app-rotulo-demo:empty { display: none; }
    app-mapa-trampas { flex: 1; }
    .panel { display: flex; flex-direction: column; min-height: 0; border-top: 1px solid var(--borde); background: var(--superficie); }
    .panel.abierto { flex: 0 1 45%; }
    .panel.solo { flex: 1; border: 0; background: none; }
    .asa { padding-inline: var(--espacio-5); border: 0; }
    .contenido { overflow-y: auto; padding: var(--espacio-3) var(--espacio-5) var(--espacio-5); }
  `,
  template: `
    <ion-header class="ion-no-border">
      <ion-toolbar class="vt-barra">
        <ion-buttons slot="start"><ion-back-button defaultHref="/ajustes" text="" aria-label="Volver" /></ion-buttons>
        <ion-title>Mapa</ion-title>
      </ion-toolbar>
    </ion-header>
    @if (error()) { <app-aviso clave="mapa" [texto]="error()" accion="Reintentar" (actuar)="cargar()" /> }
    <ion-content [scrollY]="false">
      <div class="pantalla">
        <div class="filtro">
          <app-filtro-parroquia [trampas]="lista()" />
          @if (simulada()) { <app-etiqueta-simulado /> }
        </div>
        @if (conMapa()) {
          <div class="zona-mapa">
            <app-rotulo-demo />
            @if (visible()) {
              <app-mapa-trampas [marcas]="marcas()" [posicion]="posicion()" [contornos]="parroquias.contornos()" [parroquia]="parroquias.elegida()" (elegir)="inspeccionarPorId($event)" />
            }
          </div>
        }
        <section class="panel" [class.abierto]="conMapa() && abierto()" [class.solo]="!conMapa()">
          @if (conMapa()) {
            <button type="button" class="ui-pliegue asa" [attr.aria-expanded]="abierto()" (click)="abierto.set(!abierto())">
              <strong>{{ marcas().length === 1 ? '1 ovitrampa' : marcas().length + ' ovitrampas' }}</strong>
              <ion-icon name="chevron-up" aria-hidden="true" />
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
        <ul class="ui-filas">
          @for (i of ordenadas(); track i.trampa.objeto_id) {
            <li>
              <button type="button" class="ui-linea" (click)="inspeccionar(i.trampa)">
                <span class="nombre">{{ i.nombre }}</span>
                @if (i.trampa.tipo !== 'OVITRAMPA') { <span class="detalle">{{ i.tipo }}</span> }
                @if (i.metros !== null) { <span class="dato">{{ i.distancia }}</span> }
              </button>
            </li>
          }
        </ul>
        @if (!ordenadas().length) {
          @if (lista().length && parroquias.mias()) {
            <ui-vacio ilustracion="sin-resultados" titulo="Tus parroquias aún no tienen ovitrampas" texto="Elige «Ver todas» arriba para ver las demás." />
          } @else {
            <ui-vacio ilustracion="sin-resultados" titulo="Todavía no hay ovitrampas" texto="Cuando tengas ovitrampas en tu ruta, aparecerán aquí." />
          }
        }
        @if (notaUrbana(); as nota) {
          <p class="vt-suave limites">{{ parroquias.nombre() }}: {{ nota }}</p>
        }
        @if (parroquias.fuentes(); as f) {
          <p class="vt-suave limites">{{ textoCabecera }} {{ textoFuentes(f) }}</p>
        }
          </div>
          }
        </section>
      </div>
    </ion-content>
  `,
})
export class MapaPage {
  private readonly trampas = inject(Trampas);
  private readonly demo = inject(Demo);
  private readonly router = inject(Router);

  private readonly zonas = inject(Zonas);
  private readonly turnoAvisos = inject(TurnoAvisos);

  readonly lista = signal<Trampa[]>([]);
  readonly parroquias = inject(Parroquias);
  readonly textoCabecera = TEXTO_CABECERA;
  readonly textoFuentes = textoFuentes;
  private readonly delLugar = computed(() => this.parroquias.deRuta(this.lista()));
  /** Zonas de demostración: los nombres van limpios y la pantalla lleva una sola etiqueta. */
  readonly simulada = computed(() => this.delLugar().some((t) => SIMULADO.test(nombreZona(this.nombres(), t.zona_id))));
  readonly notaUrbana = computed(() => this.parroquias.datos()?.parroquias.flatMap((p) => p.urbanas).find((u) => u.codigo === this.parroquias.elegida())?.nota);
  private readonly nombres = signal<NombresZona>({});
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
    this.delLugar().map((t) => {
      const [lng, lat] = t.ubicacion.coordinates;
      const estado = estadoTrampa(t.objeto_id, this.visitadas(), this.cola());
      return { id: t.objeto_id, nombre: this.nombre(t), estado, lat, lng };
    }),
  );

  private nombre(t: Trampa): string {
    const zona = this.nombres()[t.zona_id];
    return zona ? nombreClaro(nombreTrampa(t), nombreZona(this.nombres(), t.zona_id).replace(SIMULADO, '')) : nombreTrampa(t);
  }

  readonly ordenadas = computed(() => {
    const aqui = this.posicion();
    return this.delLugar()
      .map((trampa) => {
        const [lng, lat] = trampa.ubicacion.coordinates;
        const metros = aqui && distanciaMetros(aqui, { lat, lng });
        return { trampa, nombre: this.nombre(trampa), tipo: tipoLegible(trampa.tipo), metros, distancia: distanciaLegible(metros) };
      })
      .sort((a, b) => (a.metros ?? 0) - (b.metros ?? 0));
  });

  constructor() {
    addIcons({ chevronUp });
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      untracked(() => void this.marcar());
    });
  }

  async ionViewWillEnter(): Promise<void> {
    void this.ubicar();
    void this.zonas.cargar().then((n) => this.nombres.set(n));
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
      const [{ lista }] = await Promise.all([this.trampas.cargar(), this.parroquias.cargarMias()]);
      this.lista.set(lista);
      this.turnoAvisos.olvidar('mapa');
      if (this.lista().some((t) => t.parroquia_id)) void this.parroquias.cargarContornos();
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
