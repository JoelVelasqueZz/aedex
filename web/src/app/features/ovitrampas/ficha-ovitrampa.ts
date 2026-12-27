import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, inject, input, output, signal, untracked } from '@angular/core';
import { Router } from '@angular/router';
import { descargarArchivo } from '../../core/csv';
import { dia, fechaHora } from '../../core/fechas';
import { InspeccionesApi } from '../../core/inspecciones-api';
import { Simulado } from '../../core/simulado';
import { Esqueleto } from '../../ui/esqueleto';
import { EstadoError } from '../../ui/estado-error';
import { Foto, Fotos } from '../../ui/fotos';
import { PanelLateral } from '../../ui/panel-lateral';
import { UsuariosApi } from '../usuarios/usuarios-api';
import { ESTADOS } from './estados';
import { Lote, Movimiento, Ovitrampa, OvitrampasApi, Punto } from './ovitrampas-api';

const TIPOS: Record<Movimiento['tipo'], string> = { INSTALACION: 'Instalación', REUBICACION: 'Reubicación', RETIRO: 'Retiro' };
/** Las más recientes: el resto está en Inspecciones. */
const FOTOS = 6;
const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 1 });

/** Detalle de una ovitrampa: dónde está, su historial, reimprimir su QR y retirarla. */
@Component({
  selector: 'app-ficha-ovitrampa',
  imports: [Esqueleto, EstadoError, Fotos, PanelLateral],
  template: `
    @let t = trampa();
    <app-panel-lateral [titulo]="simulado.codigo(t.nombre)" (cerrar)="cerrar.emit()">
      <dl>
        <dt>Estado</dt>
        <dd>{{ situacion() }}</dd>
        @if (t.estado !== 'SIN_INSTALAR') {
          <dt>Registro</dt>
          <dd>{{ t.instalado_en ? 'Instalada el ' + fechaHora(t.instalado_en) + instalador() : !t.ubicacion ? 'Nunca se instaló' : t.creado_en ? 'Registrada el ' + fechaHora(t.creado_en) : 'Registrada con coordenadas' }}</dd>
        }
        @if (t.ubicacion; as u) {
          <dt>Zona</dt>
          <dd>{{ zona()(t.zona_id) }}</dd>
          <dt>Coordenadas</dt>
          <dd>{{ coordenadas(u) }}</dd>
        }
        @if (lote(); as l) {
          <dt>Lote de QR</dt>
          <dd>{{ dia(l.creado_en) }}{{ l.nota ? ' · ' + l.nota : '' }}</dd>
        }
      </dl>
      @if (t.estado === 'SIN_INSTALAR') {
        <p class="suave">Se instala cuando un técnico escanee su QR en el sitio. Hasta entonces no sale en el mapa ni en los indicadores.</p>
      }

      @if (t.estado !== 'SIN_INSTALAR') {
        <h3 class="sobretitulo">Fotos de las visitas</h3>
        @let f = fotos();
        @if (f === 'cargando') {
          <app-esqueleto />
        } @else if (f === 'error') {
          <app-estado-error mensaje="No se pudieron cargar las fotos." (reintentar)="traerFotos()" />
        } @else if (f.length) {
          <app-fotos [fotos]="f" />
        } @else {
          <p class="suave">Sin fotos.</p>
        }
      }

      <h3 class="sobretitulo">Historial</h3>
      @if (historial() === 'cargando') {
        <app-esqueleto />
      } @else if (historial() === 'error') {
        <app-estado-error mensaje="No se pudo cargar el historial." (reintentar)="cargar()" />
      } @else {
        <ol>
          @for (m of movimientos(); track m.id) {
            <li>
              <strong>{{ tipos[m.tipo] }}</strong> · {{ fechaHora(m.capturado_en) }}
              <span class="suave">{{ detalle(m) }}</span>
            </li>
          } @empty {
            <li class="suave">Sin movimientos registrados.</li>
          }
        </ol>
      }

      @if (error()) {
        <p class="aviso error" role="alert">{{ error() }}</p>
      }
      @if (t.estado !== 'RETIRADO') {
        <div class="acciones">
          <button type="button" [disabled]="ocupado()" (click)="reimprimir()">Reimprimir QR</button>
          @if (t.ubicacion) {
            <button type="button" (click)="verEnMapa(t.ubicacion)">Ver en el mapa</button>
          }
          @if (!confirmando()) {
            <button type="button" (click)="confirmando.set(true)">Retirar ovitrampa</button>
          }
        </div>
        @if (confirmando()) {
          <div class="confirmar" role="group" aria-label="Confirmar el retiro">
            <strong>¿Retirar {{ simulado.codigo(t.nombre) }}?</strong>
            <p>Su QR dejará de servir y saldrá del mapa. No se puede deshacer. Las inspecciones guardadas se conservan.</p>
            <button type="button" class="principal" [disabled]="ocupado()" (click)="retirar()">Sí, retirar</button>
            <button type="button" [disabled]="ocupado()" (click)="confirmando.set(false)">Cancelar</button>
          </div>
        }
      }
    </app-panel-lateral>
  `,
  styles: `
    p, h3 { margin: 0; }
    dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--espacio-2) var(--espacio-4); margin: 0; }
    dt { color: var(--suave); }
    dd { margin: 0; overflow-wrap: anywhere; }
    ol { margin: 0; padding: 0; list-style: none; }
    li { position: relative; padding: 0 0 var(--espacio-4) var(--espacio-5); }
    li::before { content: ''; position: absolute; left: 0; top: 7px; width: 9px; height: 9px; border: 2px solid var(--serie-1); border-radius: 50%; }
    li:not(:last-child)::after { content: ''; position: absolute; left: 4px; top: 20px; bottom: -3px; width: 1px; background: var(--borde); }
    li.suave { padding: 0; }
    li.suave::before { content: none; }
    li span { display: block; }
    .confirmar { display: flex; flex-wrap: wrap; gap: var(--espacio-2) var(--espacio-3); padding: var(--espacio-4); border-radius: var(--radio-s); background: var(--acento-fondo); animation: abrir 260ms cubic-bezier(0.16, 1, 0.3, 1); }
    .confirmar strong, .confirmar p { flex-basis: 100%; }
    .confirmar strong { color: var(--titulo); }
    @keyframes abrir { from { opacity: 0; translate: 0 -8px; } }
    .acciones { display: flex; flex-wrap: wrap; gap: var(--espacio-2); }
  `,
})
export class FichaOvitrampa {
  private readonly api = inject(OvitrampasApi);
  private readonly inspecciones = inject(InspeccionesApi);
  private readonly usuarios = inject(UsuariosApi);
  private readonly router = inject(Router);
  protected readonly simulado = inject(Simulado);

  readonly trampa = input.required<Ovitrampa>();
  readonly lote = input<Lote>();
  readonly zona = input.required<(id: string | null) => string>();
  readonly cerrar = output<void>();
  readonly retirada = output<void>();

  protected readonly tipos = TIPOS;
  protected readonly fechaHora = fechaHora;
  protected readonly dia = dia;
  protected readonly historial = signal<Movimiento[] | 'cargando' | 'error'>('cargando');
  protected readonly fotos = signal<Foto[] | 'cargando' | 'error'>('cargando');
  protected readonly confirmando = signal(false);
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  private readonly nombres = signal<ReadonlyMap<number, string>>(new Map());
  private turno = 0;

  protected readonly movimientos = computed(() => {
    const h = this.historial();
    return typeof h === 'string' ? [] : h;
  });
  /** « por Ana Ríos», cuando ya se sabe el nombre. */
  protected readonly instalador = computed(() => {
    const m = this.movimientos().find((x) => x.tipo === 'INSTALACION');
    const nombre = m && this.nombres().get(m.usuario_id);
    return nombre ? ` por ${nombre}` : '';
  });
  protected readonly situacion = computed(() => {
    const { estado } = this.trampa();
    const cambio = this.movimientos().find((m) => m.tipo === 'REUBICACION');
    return ESTADOS[estado].uno + (cambio && estado === 'ACTIVO' ? ` · reubicada el ${dia(cambio.capturado_en)}` : '');
  });

  constructor() {
    // Otra ovitrampa, o la misma con otro estado: su historial también cambió
    effect(() => {
      this.trampa();
      untracked(() => {
        this.confirmando.set(false);
        this.error.set('');
        void this.cargar();
        void this.traerFotos();
      });
    });
  }

  protected async traerFotos(): Promise<void> {
    const { id, estado } = this.trampa();
    if (estado === 'SIN_INSTALAR') return;
    this.fotos.set('cargando');
    try {
      const { items } = await this.inspecciones.listar({ objeto_id: id, con_foto: true, tamano: FOTOS });
      if (id !== this.trampa().id) return;
      this.fotos.set(items.flatMap((i) => i.fotos.map((foto) => ({
        id: `${i.id}/${foto}`,
        alt: `Foto de la visita del ${fechaHora(i.timestamp)}`,
        pie: dia(i.timestamp),
        mini: () => this.inspecciones.foto(i.id, foto, true),
        completa: () => this.inspecciones.foto(i.id, foto),
      }))).slice(0, FOTOS));
    } catch {
      if (id === this.trampa().id) this.fotos.set('error');
    }
  }

  protected async cargar(): Promise<void> {
    const turno = ++this.turno;
    this.historial.set('cargando');
    try {
      const lista = await this.api.movimientos(this.trampa().id);
      if (turno !== this.turno) return;
      this.historial.set(lista);
      void this.nombrar(lista);
    } catch {
      if (turno === this.turno) this.historial.set('error');
    }
  }

  /** Los nombres llegan después y nunca bloquean la ficha: sin ellos se ve «Usuario N». */
  private async nombrar(lista: Movimiento[]): Promise<void> {
    const ids = [...new Set(lista.map((m) => m.usuario_id))].filter((id) => !this.nombres().has(id));
    if (!ids.length) return;
    try {
      const nuevos = await this.usuarios.nombres(ids);
      this.nombres.update((n) => new Map([...n, ...nuevos.map((u) => [u.id, u.nombre] as const)]));
    } catch {
      // servidor anterior o sin conexión
    }
  }

  protected coordenadas({ coordinates: [lng, lat] }: Punto): string {
    return `${lat.toFixed(5)}, ${lng.toFixed(5)}`;
  }

  protected detalle(m: Movimiento): string {
    const nombre = this.zona();
    return [
      this.nombres().get(m.usuario_id) ?? `Usuario ${m.usuario_id}`,
      m.tipo === 'REUBICACION' && (m.zona_anterior === m.zona_id ? `Dentro de ${nombre(m.zona_id)}` : `De ${nombre(m.zona_anterior)} a ${nombre(m.zona_id)}`),
      m.tipo === 'REUBICACION' && m.ubicacion_anterior && `antes en ${this.coordenadas(m.ubicacion_anterior)}`,
      m.precision_m !== null && `precisión de ${numero.format(m.precision_m)} m`,
      m.capturado_offline && 'sin conexión',
    ].filter(Boolean).join(' · ');
  }

  protected verEnMapa({ coordinates: [lng, lat] }: Punto): void {
    void this.router.navigate(['/mapa'], { queryParams: { lat, lng, etiqueta: this.simulado.codigo(this.trampa().nombre) } });
  }

  protected async reimprimir(): Promise<void> {
    const { id, nombre } = this.trampa();
    await this.intentar(async () => {
      descargarArchivo(`aedex-qr-${nombre.replace(/[^\w-]+/g, '-')}.pdf`, await this.api.pdfTrampa(id));
    }, 'No se pudo descargar el QR. Vuelve a intentarlo.');
  }

  protected async retirar(): Promise<void> {
    await this.intentar(async () => {
      await this.api.retirar(this.trampa().id);
      this.retirada.emit();
    }, 'No se pudo retirar. Vuelve a intentarlo.');
  }

  private async intentar(accion: () => Promise<void>, mensaje: string): Promise<void> {
    this.error.set('');
    this.ocupado.set(true);
    try {
      await accion();
    } catch (e) {
      const motivo = (e as HttpErrorResponse).status === 409 ? (e as HttpErrorResponse).error?.message : '';
      this.error.set(typeof motivo === 'string' && motivo ? motivo : mensaje);
    } finally {
      this.ocupado.set(false);
    }
  }
}
