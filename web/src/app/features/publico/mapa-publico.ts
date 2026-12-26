import { Component, computed, inject, signal } from '@angular/core';
import { NivelParte, PARTES } from '../../core/partes';
import { CantonGeo, Territorio, cargarTerritorio, trazado } from '../../relieve/datos-relieve';
import { Pestana, Pestanas } from '../../ui/pestanas';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import type { EstadoDatos } from '../../ui/tarjeta-indicador';
import { Contornos, MapaPublico, PublicoApi } from './publico-api';

type Vista = 'cantones' | 'parroquias';

const LECTURA: Record<Exclude<NivelParte, 'sin'>, string> = {
  '0': 'ninguna ovitrampa leída tenía huevos',
  '1': 'hasta 1 de cada 4 ovitrampas leídas tenía huevos',
  '2': 'hasta la mitad de las ovitrampas leídas tenía huevos',
  '3': 'más de la mitad de las ovitrampas leídas tenía huevos',
};
const dia = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const fecha = (iso: string) => dia.format(new Date(`${iso}T00:00:00Z`));

/**
 * El Oro por cantón o por parroquia, en un SVG propio: sin mapa de calles, así que abrir esta página
 * no le dice a nadie más la IP de quien la visita.
 */
@Component({
  selector: 'app-mapa-publico',
  imports: [Pestanas, TarjetaGrafico],
  template: `
    <app-tarjeta-grafico
      titulo="Ovitrampas con huevos del mosquito" fuente="inspecciones de demostración de AEDEX. Límites: Ministerio de Gobierno (CONALI), CC BY 4.0, simplificados" [estado]="estado()" [imagen]="false" [descripcion]="periodo()" [nota]="nota()" [tabla]="tabla()"
      (reintentar)="cargar()"
    >
      <app-pestanas cabecera [opciones]="vistas" nombre="Ver el mapa por" [activa]="vista()" (activaChange)="cambiar($event)" />
      <p class="que-es">Una ovitrampa es un recipiente con agua que se revisa para ver si el mosquito dejó huevos.</p>
      <div role="tabpanel" [id]="'panel-' + vista()" [attr.aria-labelledby]="'pestana-' + vista()">
        <svg [attr.viewBox]="marco()" role="group" [attr.aria-label]="vista() === 'cantones' ? 'Cantones de El Oro' : 'Parroquias de El Oro'">
          <defs>
            <pattern id="trama-publica" width="3" height="3" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <rect class="hueco" width="3" height="3" /><rect class="raya" width="0.9" height="3" />
            </pattern>
          </defs>
          @for (z of zonas(); track z.id) {
            <path
              class="zona" [class]="'n-' + z.nivel" [class.vista]="z.id === senalada()?.id" [attr.d]="z.d" [attr.fill]="z.nivel === 'sin' ? 'url(#trama-publica)' : null"
              [attr.role]="z.nivel === 'sin' ? null : 'button'" [attr.tabindex]="z.nivel === 'sin' ? null : 0" [attr.aria-label]="z.nivel === 'sin' ? null : z.nombre + ': ' + z.lectura"
              (click)="elegida.set(z.id)" (keydown.enter)="elegida.set(z.id)" (focus)="enfocar(z.id)" (pointerenter)="encima.set(z.id)" (pointerleave)="encima.set(null)"
            />
          }
          @if (vista() === 'parroquias') {
            <path class="cantones" [attr.d]="bordes()" />
          }
          @if (senalada(); as s) { <path class="contorno" [attr.d]="s.d" /> }
        </svg>
        <p class="lectura" aria-live="polite">
          @if (senalada(); as s) { <strong>{{ s.nombre }}:</strong> {{ s.lectura }}. } @else { Toca {{ vista() === 'cantones' ? 'un cantón' : 'una parroquia' }} para ver su dato. }
        </p>
        <ul class="leyenda" aria-label="Parte de las ovitrampas leídas que tenía huevos">
          @for (p of leyenda(); track p.nivel) { <li><i [class]="'n-' + p.nivel"></i>{{ p.texto }}</li> }
        </ul>
      </div>
    </app-tarjeta-grafico>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    app-pestanas { display: block; }
    .que-es { margin: 0 0 var(--espacio-3); color: var(--suave); }
    svg { display: block; width: 100%; max-height: 520px; }
    .zona { cursor: pointer; stroke: var(--superficie); stroke-width: 0.5; stroke-linejoin: round; outline: none; }
    .cantones { fill: none; stroke: var(--suave); stroke-width: 0.5; stroke-linejoin: round; pointer-events: none; }
    .contorno { fill: none; stroke: var(--titulo); stroke-width: 1; stroke-linejoin: round; pointer-events: none; }
    path.n-0 { fill: var(--tono-0); }
    path.n-1 { fill: var(--tono-1); }
    path.n-2 { fill: var(--tono-2); }
    path.n-3 { fill: var(--tono-3); }
    .hueco { fill: var(--hundido); }
    .raya { fill: var(--parte-sin); }
    .lectura { min-height: 3em; margin: var(--espacio-3) 0 0; }
    .leyenda { display: flex; flex-wrap: wrap; gap: var(--espacio-1) var(--espacio-4); margin: 0; padding: 0; list-style: none; color: var(--suave); font-size: var(--letra-detalle); }
    li { display: flex; align-items: center; gap: var(--espacio-2); }
    i { width: 16px; height: 16px; flex: none; border: 1px solid var(--borde-control); border-radius: 50%; }
    i.n-0 { background: var(--tono-0); }
    i.n-1 { background: var(--tono-1); }
    i.n-2 { background: var(--tono-2); }
    i.n-3 { background: var(--tono-3); }
    i.n-sin { background: var(--trama); }
  `,
})
export class MapaPublicoVista {
  private readonly api = inject(PublicoApi);

  protected readonly vistas: Pestana[] = [{ id: 'cantones', texto: 'Cantones' }, { id: 'parroquias', texto: 'Parroquias' }];
  protected readonly vista = signal<Vista>('cantones');
  protected readonly elegida = signal<string | null>(null);
  protected readonly encima = signal<string | null>(null);

  private readonly niveles = signal<MapaPublico | null | 'error'>(null);
  private readonly territorio = signal<Territorio | null | 'error'>(null);
  private readonly contornos = signal<Contornos | null | 'error'>(null);

  protected readonly estado = computed<EstadoDatos>(() => {
    const partes = [this.niveles(), this.territorio(), ...(this.vista() === 'parroquias' ? [this.contornos()] : [])];
    return partes.includes('error') ? 'error' : partes.includes(null) ? 'cargando' : 'ok';
  });
  private readonly datos = computed(() => {
    const n = this.niveles();
    return n && n !== 'error' ? n : null;
  });
  private readonly base = computed(() => {
    const t = this.territorio();
    return t && t !== 'error' ? t : null;
  });

  protected readonly zonas = computed(() => {
    const [datos, base, contornos] = [this.datos(), this.base(), this.contornos()];
    if (!datos || !base) return [];
    // Los islotes de pocas hectáreas a esta escala son motas sueltas
    const dibujar = (g: CantonGeo) => trazado({ ...g, poligonos: g.poligonos.filter((p, _, todos) => todos.length === 1 || p[0].length > 8) }, base.relieve);
    const zona = (g: CantonGeo, nombre: string, nivel: NivelParte, falta: string) => ({ id: g.id, nombre, nivel, lectura: nivel === 'sin' ? falta : LECTURA[nivel], d: dibujar(g) });
    if (this.vista() === 'cantones') {
      const por = new Map(datos.cantones.map((c) => [c.canton, c.nivel]));
      return base.cantones.map((c) => zona(c, c.nombre, por.get(c.nombre) ?? 'sin', 'sin datos'));
    }
    if (!contornos || contornos === 'error') return [];
    const por = new Map(datos.parroquias.map((p) => [p.codigo, p.nivel]));
    return contornos.parroquias.map((p) => zona(p, p.nombre === p.canton ? p.nombre : `${p.nombre} (${p.canton})`, por.get(p.id) ?? 'sin', 'sin datos suficientes'));
  });
  protected readonly senalada = computed(() => {
    const id = this.encima() ?? this.elegida();
    return this.zonas().find((z) => z.id === id);
  });
  protected readonly bordes = computed(() => {
    const b = this.base();
    return b ? b.cantones.map((c) => trazado(c, b.relieve)).join('') : '';
  });
  /** El recorte incluye mar y vecinos; aquí solo interesa la provincia. */
  protected readonly marco = computed(() => {
    const n = this.bordes().match(/-?\d+(\.\d+)?/g)?.map(Number) ?? [0, 0, 1, 1];
    const [xs, ys] = [n.filter((_, i) => i % 2 === 0), n.filter((_, i) => i % 2)];
    const [x, y] = [Math.min(...xs) - 1, Math.min(...ys) - 1];
    return `${x} ${y} ${Math.max(...xs) + 1 - x} ${Math.max(...ys) + 1 - y}`;
  });

  protected readonly leyenda = computed(() => PARTES.map((p) => (p.nivel === 'sin' && this.vista() === 'parroquias' ? { ...p, texto: 'Sin datos suficientes' } : p)));
  protected readonly periodo = computed(() => {
    const d = this.datos();
    return d ? `Datos simulados, del ${fecha(d.desde)} al ${fecha(d.hasta)} (4 semanas).` : '';
  });
  protected readonly nota = computed(() => {
    const d = this.datos();
    if (!d) return '';
    return this.vista() === 'cantones'
      ? 'Cada cantón suma todas sus parroquias.'
      : `Una parroquia se muestra desde ${d.minimo} ovitrampas leídas. Con menos, no se dice nada, para no señalar una casa.`;
  });
  protected readonly tabla = computed(() => ({
    columnas: [this.vista() === 'cantones' ? 'Cantón' : 'Parroquia', 'Ovitrampas leídas con huevos'],
    filas: this.zonas().map((z) => [z.nombre, this.leyenda().find((p) => p.nivel === z.nivel)!.texto]),
  }));

  constructor() {
    void this.cargar();
  }

  protected cambiar(vista: string): void {
    this.vista.set(vista as Vista);
    this.elegida.set(null);
    this.encima.set(null);
    if (vista === 'parroquias') void this.cargar();
  }

  /** El teclado manda aunque el puntero siga quieto sobre otra zona. */
  protected enfocar(id: string): void {
    this.encima.set(null);
    this.elegida.set(id);
  }

  /** Pide solo lo que falta; los contornos, cuando se abren las parroquias. */
  protected async cargar(): Promise<void> {
    const traer = async <T>(s: { (): T | null | 'error'; set(v: T | null | 'error'): void }, pedir: () => Promise<T>) => {
      if (s() && s() !== 'error') return;
      s.set(null);
      s.set(await pedir().catch(() => 'error' as const));
    };
    await Promise.all([
      traer(this.niveles, this.api.mapa),
      traer(this.territorio, cargarTerritorio),
      ...(this.vista() === 'parroquias' ? [traer(this.contornos, this.api.contornos)] : []),
    ]);
  }
}
