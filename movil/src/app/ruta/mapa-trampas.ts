import { Component, ElementRef, OnDestroy, afterNextRender, effect, input, output, viewChild } from '@angular/core';
import * as L from 'leaflet';
import { Posicion } from '../core/geo';
import { marcadorHtml } from './marcadores';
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

/** Mapa de la ruta. Solo pide las teselas que se ven: sin precarga ni descargas en bloque. */
@Component({
  selector: 'app-mapa-trampas',
  styles: `
    :host { display: block; }
    div { height: 320px; border: 1px solid var(--borde); border-radius: var(--radio-l); overflow: hidden; z-index: 0; }
  `,
  template: `<div #caja role="region" aria-label="Mapa de las trampas"></div>`,
})
export class MapaTrampas implements OnDestroy {
  readonly marcas = input.required<Marca[]>();
  readonly posicion = input<Posicion | null>(null);
  readonly elegir = output<string>();

  private readonly caja = viewChild.required<ElementRef<HTMLElement>>('caja');
  private mapa?: L.Map;
  private readonly capa = L.layerGroup();
  private tamano?: ResizeObserver;
  private encuadrado = '';

  constructor() {
    afterNextRender(() => this.crear());
    effect(() => this.pintar(this.marcas(), this.posicion()));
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
    this.capa.addTo(this.mapa);
    // Ionic muestra la pestaña después de crearla: Leaflet necesita el tamaño real
    this.tamano = new ResizeObserver(() => this.mapa?.invalidateSize());
    this.tamano.observe(caja);
    this.pintar(this.marcas(), this.posicion());
  }

  private pintar(marcas: Marca[], aqui: Posicion | null): void {
    if (!this.mapa) return;
    this.capa.clearLayers();
    for (const m of marcas) {
      L.marker([m.lat, m.lng], {
        icon: L.divIcon({ className: 'vt-pin', html: marcadorHtml(m.estado, m.nombre), iconSize: [48, 48] }),
        title: `${m.nombre}, ${ESTADOS[m.estado]}`,
      })
        .on('click', () => this.elegir.emit(m.id))
        .addTo(this.capa);
    }
    if (aqui) {
      L.circleMarker([aqui.lat, aqui.lng], { radius: 7, className: 'vt-yo' })
        .bindTooltip('Tú', { permanent: true, direction: 'right' })
        .addTo(this.capa);
    }
    // Encuadra al cambiar las trampas, no con cada actualización: respeta el zoom del técnico
    const ids = marcas.map((m) => m.id).join();
    if (marcas.length && ids !== this.encuadrado) {
      this.encuadrado = ids;
      this.mapa.fitBounds(L.latLngBounds(marcas.map((m) => [m.lat, m.lng])), { padding: [32, 32], maxZoom: 18 });
    }
  }
}
