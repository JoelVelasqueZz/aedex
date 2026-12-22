import { Component, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IonButton, IonContent, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent } from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  alertCircle, checkmarkCircle, chevronForward, cloudOfflineOutline, helpCircleOutline, mapOutline, navigateOutline,
  paperPlaneOutline, scan, searchOutline, timeOutline,
} from 'ionicons/icons';
import { Aviso } from '../componentes/aviso';
import { IndicadorPendientes } from '../componentes/indicador-pendientes';
import { RotuloDemo } from '../componentes/rotulo-demo';
import { Pendiente } from '../cola/cola';
import { Sincronizador } from '../cola/sincronizador';
import { distanciaMetros, Posicion } from '../core/geo';
import { Demo } from '../core/demo/demo';
import { CENTRO_DEMO } from '../core/demo/demo-datos';
import { fechaCorta } from '../core/frescura';
import { Lecturas, sinLectura, textoHace } from '../core/lecturas';
import { Preferencias } from '../core/preferencias';
import { AvisoSinLectura } from './aviso-sin-lectura';
import { codigoError, mensajeError } from '../core/mensajes';
import { Sesion } from '../core/sesion';
import { Trampa, Trampas, nombreTrampa } from '../core/trampas';
import { Visitas } from '../core/visitas';
import { NombresZona, Zonas, nombreZona } from '../core/zonas';
import { obtenerGps } from '../inspeccion/dispositivo';
import { UiBanner, UiBoton, UiFila, UiProgreso, UiSegmentos, UiSkeleton, UiTarjeta, UiVacio, type OpcionSegmento } from '../ui';
import { CoberturaSemana } from './cobertura-semana';
import { EstadoTrampa, distanciaLegible, estadoTrampa, filtrar, progreso, tipoLegible } from './progreso';
import { sectoresDe } from './sectores';

const ESTADOS = {
  PENDIENTE: { texto: 'Pendiente', icono: 'time-outline', clase: '' },
  VISITADA: { texto: 'Visitada', icono: 'checkmark-circle', clase: 'vt-chip--bajo' },
  RECHAZADA: { texto: 'Rechazada', icono: 'alert-circle', clase: 'vt-chip--critico' },
} as const;

const FILTROS: OpcionSegmento[] = [
  { valor: '', etiqueta: 'Todas' },
  { valor: 'PENDIENTE', etiqueta: 'Pendientes' },
  { valor: 'VISITADA', etiqueta: 'Visitadas' },
  { valor: 'RECHAZADA', etiqueta: 'Rechazadas' },
];

const MAXIMO_ATRASADAS = 5;

/** Pantalla «Hoy»: cuánto falta de la ruta, qué ovitrampas llevan días sin lectura y cómo va la cola. */
@Component({
  selector: 'app-ruta',
  imports: [
    Aviso,
    RouterLink,
    RotuloDemo,
    IndicadorPendientes,
    CoberturaSemana,
    IonButton, IonContent, IonIcon, IonInput, IonModal, IonRefresher, IonRefresherContent,
    UiBanner, UiBoton, UiFila, UiProgreso, UiSegmentos, UiSkeleton, UiTarjeta, UiVacio,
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
  readonly lecturas = inject(Lecturas);

  readonly filtros = FILTROS;
  private readonly preferencias = inject(Preferencias);
  private readonly avisoLectura = inject(AvisoSinLectura);
  readonly diasLimite = this.preferencias.diasSinLectura;
  readonly fechaCopia = fechaCorta;
  readonly ayuda = signal(false);
  readonly lista = signal<Trampa[]>([]);
  private readonly nombres = signal<NombresZona>({});
  private readonly visitadas = signal<ReadonlySet<string>>(new Set());
  private readonly cola = signal<Pendiente[]>([]);
  private readonly posicion = signal<Posicion | null>(null);
  readonly zona = signal('');
  readonly estado = signal<EstadoTrampa | ''>('');
  readonly codigo = signal('');
  private readonly semanal = viewChild(CoberturaSemana);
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
  readonly porLeer = computed(() => this.avance().total - this.avance().hechas);
  readonly sectores = computed(() => sectoresDe(this.items(), (z) => nombreZona(this.nombres(), z)));
  readonly nombreSector = computed(() => nombreZona(this.nombres(), this.zona()));

  /** Cuántas hay en cola (por enviar y rechazadas) y si alguna fue rechazada. */
  readonly enCola = computed(() => this.sincronizador.pendientes() + this.sincronizador.rechazadas());
  readonly rechazadas = computed(() => this.sincronizador.rechazadas());
  readonly detalleCola = computed(() => {
    if (this.sincronizador.rechazadas()) return `${this.sincronizador.rechazadas()} rechazada${this.sincronizador.rechazadas() === 1 ? '' : 's'}: toca para revisar`;
    const u = this.sincronizador.ultimoEnvio();
    if (this.sincronizador.pendientes()) return 'Se enviará al haber señal';
    return u ? `Último envío a las ${new Date(u).toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}` : 'Nada por enviar';
  });

  private readonly atrasadas = computed(() => sinLectura(this.lecturas.lista(), this.preferencias.diasSinLectura(), new Date()));
  readonly masAtrasadas = computed(() => Math.max(0, this.atrasadas().length - MAXIMO_ATRASADAS));
  readonly atrasadasVista = computed(() =>
    this.atrasadas()
      .slice(0, MAXIMO_ATRASADAS)
      .map((l) => ({
        objeto_id: l.objeto_id,
        nombre: nombreTrampa({ objeto_id: l.objeto_id, nombre: l.nombre ?? undefined }),
        zona: nombreZona(this.nombres(), l.zona_id),
        hace: textoHace(l.dias),
      })),
  );

  constructor() {
    // El aviso local de «sin lectura» se rehace cada vez que cambia la cuenta de trampas atrasadas
    effect(() => {
      const n = this.atrasadas().length;
      const dias = this.preferencias.diasSinLectura();
      untracked(() => void this.avisoLectura.sincronizar(n, dias));
    });
    addIcons({
      alertCircle, checkmarkCircle, chevronForward, cloudOfflineOutline, helpCircleOutline, mapOutline, navigateOutline,
      paperPlaneOutline, scan, searchOutline, timeOutline,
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
    void this.lecturas.cargar();
    await Promise.all([this.cargar(), this.marcar(), this.sincronizador.contar()]);
  }

  async refrescar(evento: CustomEvent): Promise<void> {
    void this.ubicar();
    void this.semanal()?.cargar();
    void this.lecturas.cargar();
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

  quitarFiltros(): void {
    this.zona.set('');
    this.estado.set('');
    this.codigo.set('');
  }

  /** Filtra la lista de la ruta por sector y la deja a la vista. */
  verSector(id: string): void {
    this.zona.set(this.zona() === id ? '' : id);
    document.getElementById('lista-ruta')?.scrollIntoView({ block: 'start' });
  }

  irCola(): void {
    void this.router.navigateByUrl('/pendientes');
  }

  /** Desde «Sin lectura»: la lectura manual de esa ovitrampa. */
  abrir(objetoId: string): void {
    void this.router.navigate(['/inspeccion', objetoId], { queryParams: { canal: 'MANUAL' } });
  }

  inspeccionar(t: Trampa): void {
    void this.router.navigate(['/inspeccion', t.objeto_id], { queryParams: { canal: 'MANUAL' } });
  }
}
