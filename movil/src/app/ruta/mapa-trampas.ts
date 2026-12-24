import { Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { Posicion } from '../core/geo';
import { Contorno } from '../core/parroquias';
import { disponer } from './disponer';
import { grupoHtml, marcadorHtml } from './marcadores';
import { EstadoTrampa } from './progreso';
import { capaConCache } from './teselas';

export interface Marca {
  id: string;
  nombre: string;
  estado: EstadoTrampa;
  lat: number;
  lng: number;
}

const ESTADOS: Record<EstadoTrampa, string> = { PENDIENTE: 'pendiente', VISITADA: 'visitada', RECHAZADA: 'rechazada' };

/** Desde este zoom los grupos se abren en vez de juntarse. */
const ZOOM_SEPARAR = 18;

/** Mapa de la ruta. Solo pide las teselas que se ven: sin precarga ni descargas en bloque. */
@Component({
  selector: 'app-mapa-trampas',
  styles: `
    :host { display: block; min-height: 0; }
    div { height: 100%; overflow: hidden; z-index: 0; }
  `,
  template: `<div #caja role="region" aria-label="Mapa de las ovitrampas"></div>`,
})
export class MapaTrampas implements OnDestroy {
  readonly marcas = input.required<Marca[]>();
  readonly posicion = input<Posicion | null>(null);
  /** Límites de parroquias, solo para orientarse. */
  readonly contornos = input<Contorno[]>([]);
  readonly parroquia = input('');
  readonly elegir = output<string>();

  private readonly caja = viewChild.required<ElementRef<HTMLElement>>('caja');
  private mapa?: L.Map;
  private readonly capa = L.layerGroup();
  private readonly limites = L.layerGroup();
  private credito = '';
  private tamano?: ResizeObserver;
  private encuadrado = '';

  constructor() {
    afterNextRender(() => this.crear());
    effect(() => this.pintar(this.marcas(), this.posicion()));
    effect(() => this.delimitar(this.contornos(), this.parroquia()));
  }

  ngOnDestroy(): void {
    this.tamano?.disconnect();
    this.mapa?.remove();
    this.mapa = undefined;
  }

  private crear(): void {
    const caja = this.caja().nativeElement;
    this.mapa = L.map(caja, { center: [-3.2581, -79.9554], zoom: 14 });
    this.mapa.attributionControl.setPrefix(false);
    capaConCache('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      keepBuffer: 0,
      updateWhenIdle: true,
      attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
    }).addTo(this.mapa);
    this.limites.addTo(this.mapa);
    this.capa.addTo(this.mapa);
    // Ionic muestra la pestaña después de crearla: Leaflet necesita el tamaño real
    this.tamano = new ResizeObserver(() => this.mapa?.invalidateSize());
    this.tamano.observe(caja);
    this.mapa.on('zoomend', () => this.pintar(this.marcas(), this.posicion()));
    this.pintar(this.marcas(), this.posicion());
    this.delimitar(this.contornos(), this.parroquia());
  }

  /** Oficial con línea continua, urbana a trazos: vienen de fuentes distintas. */
  private delimitar(contornos: Contorno[], elegida: string): void {
    if (!this.mapa) return;
    this.limites.clearLayers();
    if (this.credito) this.mapa.attributionControl.removeAttribution(this.credito);
    const urbanas = contornos.some((c) => c.properties.capa === 'urbana');
    this.credito = contornos.length ? `Parroquias: CONALI (CC BY 4.0), simplificadas${urbanas ? '. Urbanas: Prefectura de El Oro (LOTAIP 2023)' : ''}` : '';
    if (this.credito) this.mapa.attributionControl.addAttribution(this.credito);
    // La elegida, al final: su trazo queda por encima del de sus vecinas
    for (const c of [...contornos].sort((a, b) => Number(a.id === elegida) - Number(b.id === elegida))) {
      const className = `vt-limite vt-limite--${c.properties.capa}${c.id === elegida ? ' vt-limite--elegida' : ''}`;
      L.geoJSON(c as never, { interactive: false, style: { className } } as L.GeoJSONOptions).addTo(this.limites);
    }
  }

  private pintar(marcas: Marca[], aqui: Posicion | null): void {
    if (!this.mapa) return;
    // Encuadra al cambiar las trampas, no con cada actualización: respeta el zoom del técnico
    const ids = marcas.map((m) => m.id).join();
    if (marcas.length && ids !== this.encuadrado) {
      this.encuadrado = ids;
      this.mapa.fitBounds(L.latLngBounds(marcas.map((m) => [m.lat, m.lng])), {
        padding: [28, 28],
        maxZoom: ZOOM_SEPARAR,
        animate: false,
      });
    }
    this.capa.clearLayers();
    this.marcar(marcas);
    if (aqui) {
      L.circleMarker([aqui.lat, aqui.lng], { radius: 7, className: 'vt-yo' })
        .bindTooltip('Tú', { direction: 'right' })
        .addTo(this.capa);
    }
  }

  private marcar(marcas: Marca[]): void {
    const mapa = this.mapa!;
    const zoom = mapa.getZoom();
    const porId = new Map(marcas.map((m) => [m.id, m]));
    const puntos = marcas.map((m) => ({ id: m.id, ...mapa.project([m.lat, m.lng], zoom) }));
    for (const { ids, x, y } of disponer(puntos, zoom >= ZOOM_SEPARAR)) {
      const donde = mapa.unproject([x, y], zoom);
      const m = porId.get(ids[0])!;
      const solo = ids.length === 1;
      L.marker(donde, {
        icon: L.divIcon({
          className: 'vt-pin',
          html: solo ? marcadorHtml(m.estado, m.nombre) : grupoHtml(ids.length),
          iconSize: [48, 48],
          // El número de un grupo flota sobre su lugar: debajo suele estar el nombre de la ciudad
          iconAnchor: solo ? [24, 24] : [24, 54],
        }),
        title: solo ? `${m.nombre}, ${ESTADOS[m.estado]}` : `${ids.length} ovitrampas: acercar`,
      })
        .on('click', () => (solo ? this.elegir.emit(m.id) : mapa.setView(donde, ZOOM_SEPARAR)))
        .addTo(this.capa);
    }
  }
}
