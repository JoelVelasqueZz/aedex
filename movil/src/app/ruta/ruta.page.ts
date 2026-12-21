import { Component, ElementRef, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent,
  IonSelect, IonSelectOption, IonTitle, IonToolbar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircle, checkmarkCircle, chevronForward, cloudOfflineOutline, helpCircleOutline, navigateOutline, scan,
  searchOutline, timeOutline,
} from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { distanciaMetros, Posicion } from '../core/geo';
import { Demo } from '../core/demo/demo';
import { CENTRO_DEMO } from '../core/demo/demo-datos';
import { codigoError, mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { Visitas } from '../core/visitas';
import { NombresZona, Zonas, nombreZona } from '../core/zonas';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiBoton, UiSkeleton, UiVacio } from '../ui';
import { CoberturaSemana } from './cobertura-semana';
import { EstadoTrampa, distanciaLegible, estadoTrampa, filtrar, progreso, tipoLegible } from './progreso';

const ESTADOS = {
  PENDIENTE: { texto: 'Pendiente', icono: 'time-outline', clase: '' },
  VISITADA: { texto: 'Visitada', icono: 'checkmark-circle', clase: 'vt-chip--bajo' },
  RECHAZADA: { texto: 'Rechazada', icono: 'alert-circle', clase: 'vt-chip--critico' },
} as const;

const FILTROS: { valor: EstadoTrampa | ''; texto: string }[] = [
  { valor: '', texto: 'Todas' },
  { valor: 'PENDIENTE', texto: 'Pendientes' },
  { valor: 'VISITADA', texto: 'Visitadas' },
  { valor: 'RECHAZADA', texto: 'Rechazadas' },
];

/** Pantalla «Hoy»: cuánto falta de la ruta y qué trampa sigue. */
@Component({
  selector: 'app-ruta',
  imports: [
    Aviso,
    RouterLink,
    RotuloDemo,
    CoberturaSemana,
    IonButton, IonButtons, IonContent, IonFooter, IonHeader, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent,
    IonSelect, IonSelectOption, IonTitle, IonToolbar, UiBoton, UiSkeleton, UiVacio,
  ],
  templateUrl: 'ruta.page.html',
  styleUrl: 'ruta.page.scss',
})
export class RutaPage {
  private readonly trampas = inject(Trampas);
  private readonly zonasApi = inject(Zonas);
  private readonly visitas = inject(Visitas);
  private readonly sesion = inject(Sesion);
  private readonly router = inject(Router);
  private readonly sincronizador = inject(Sincronizador);
  private readonly demo = inject(Demo);

  readonly filtros = FILTROS;
  readonly hojaZona = { header: 'Filtrar por zona' };
  readonly ayuda = signal(false);
  readonly lista = signal<Trampa[]>([]);
  private readonly nombres = signal<NombresZona>({});
  private readonly visitadas = signal<ReadonlySet<string>>(new Set());
  private readonly cola = signal<Pendiente[]>([]);
  private readonly posicion = signal<Posicion | null>(null);
  readonly zona = signal('');
  readonly estado = signal<EstadoTrampa | ''>('');
  readonly codigo = signal('');
  private readonly fila = viewChild<ElementRef<HTMLElement>>('fila');
  private readonly semanal = viewChild(CoberturaSemana);
  readonly hayMas = signal(false);
  readonly cargando = signal(true);
  readonly sinConexion = signal(false);
  readonly error = signal('');

  readonly hoy = new Intl.DateTimeFormat('es-EC', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  private readonly items = computed(() =>
    this.lista().map((trampa) => {
      const estado = estadoTrampa(trampa.objeto_id, this.visitadas(), this.cola());
      const [lng, lat] = trampa.ubicacion.coordinates;
      const aqui = this.posicion();
      return {
        trampa,
        estado,
        chip: ESTADOS[estado],
        nombre: nombreTrampa(trampa),
        detalle: `${tipoLegible(trampa.tipo)} en ${nombreZona(this.nombres(), trampa.zona_id)}`,
        distancia: distanciaLegible(aqui && distanciaMetros(aqui, { lat, lng })),
      };
    }),
  );
  readonly visibles = computed(() => filtrar(this.items(), { zona: this.zona(), estado: this.estado(), codigo: this.codigo() }));
  readonly avance = computed(() => progreso(this.items().map((i) => i.estado)));
  readonly zonas = computed(() =>
    [...new Set(this.lista().map((t) => t.zona_id))]
      .map((id) => ({ id, nombre: nombreZona(this.nombres(), id) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')),
  );

  constructor() {
    addIcons({ alertCircle, checkmarkCircle, chevronForward, cloudOfflineOutline, helpCircleOutline, navigateOutline, scan, searchOutline, timeOutline });
    // La flecha de «hay más filtros» depende del ancho: se mide al pintar y al girar
    effect((alLimpiar) => {
      const fila = this.fila()?.nativeElement;
      if (!fila || !('ResizeObserver' in globalThis)) return;
      const observador = new ResizeObserver(() => this.medir(fila));
      observador.observe(fila);
      alLimpiar(() => observador.disconnect());
    });
    // El envío en segundo plano puede cambiar una trampa a rechazada
    effect(() => {
      this.sincronizador.pendientes();
      this.sincronizador.rechazadas();
      untracked(() => {
        void this.marcar();
        void this.semanal()?.cargar();
      });
    });
  }

  async ionViewWillEnter(): Promise<void> {
    void this.ubicar();
    void this.semanal()?.cargar();
    await Promise.all([this.cargar(), this.marcar(), this.sincronizador.contar()]);
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    void this.ubicar();
    void this.semanal()?.cargar();
    await this.cargar();
    (evento.target as HTMLIonRefresherElement).complete();
  }

  async cargar(): Promise<void> {
    this.error.set('');
    try {
      const [{ lista, sinConexion }, nombres] = await Promise.all([this.trampas.cargar(), this.zonasApi.cargar()]);
      this.nombres.set(nombres);
      this.lista.set(lista);
      this.sinConexion.set(sinConexion);
      if (!lista.some((t) => t.zona_id === this.zona())) this.zona.set('');
    } catch (e) {
      this.error.set(`${mensajeError(e)} (${codigoError(e)})`);
    } finally {
      this.cargando.set(false);
    }
  }

  private async marcar(): Promise<void> {
    const usuario = this.sesion.usuario()?.id;
    if (!usuario) return;
    const [visitadas, cola] = await Promise.all([this.visitas.deHoy(usuario), this.sincronizador.propias()]);
    this.visitadas.set(visitadas);
    this.cola.set(cola);
  }

  /** La distancia es orientativa: sin GPS la lista se ve igual, sin ella. */
  private async ubicar(): Promise<void> {
    try {
      this.posicion.set(this.demo.datos() ? CENTRO_DEMO : await obtenerGps());
    } catch {
      this.posicion.set(null);
    }
  }

  medir(fila: HTMLElement): void {
    this.hayMas.set(fila.scrollLeft + fila.clientWidth < fila.scrollWidth - 8);
  }

  quitarFiltros(): void {
    this.zona.set('');
    this.estado.set('');
    this.codigo.set('');
  }

  inspeccionar(t: Trampa): void {
    void this.router.navigate(['/inspeccion', t.objeto_id], { queryParams: { canal: 'MANUAL' } });
  }
}
