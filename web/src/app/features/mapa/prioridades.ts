import { Component, computed, input, output, signal } from '@angular/core';
import { quitarSufijoSimulado } from '../../core/simulado';
import { ChipSeveridad } from '../../ui/chip-severidad';
import { codigoCorto } from './periodo';
import { Severidad, Umbrales } from './simbologia';

export interface Prioridad {
  id: string;
  barrio: string;
  canton: string;
  huevos: number;
  severidad: Severidad | null;
  fecha: string;
}
export interface Cuentas {
  con: number;
  sin: number;
  sinLectura: number;
  desconocidas: number;
  /** De las que tienen huevos, las que registró el equipo: Resumen no las cuenta como focos. */
  delEquipo?: number;
}

const CORTA = 5;

/** «¿Dónde hay que actuar hoy?»: primero el lugar, luego por qué, luego los demás. */
@Component({
  selector: 'app-prioridades',
  imports: [ChipSeveridad],
  template: `
    <p class="periodo">{{ periodo() }}</p>
    @let c = cuentas();
    @if (lista()[0]; as p) {
      <h2>{{ pasado() ? 'Lo más alto fue en' : 'Empieza por' }} {{ limpio(p.barrio) }}{{ p.canton && !p.barrio.includes(p.canton) ? ', ' + p.canton : '' }}</h2>
      <p class="porque">Una ovitrampa tenía <strong>{{ p.huevos }} huevos</strong> el {{ p.fecha }}, la cifra más alta {{ lugar() }}.</p>
    } @else {
      <h2>{{ vacio() }}</h2>
    }
    @if (contando()) {
      <div class="parte"><span class="espera"></span></div>
      <p class="claves" role="status">Contando las lecturas…</p>
    } @else if (total()) {
      <div class="parte" role="img" [attr.aria-label]="c.con + ' con huevos, ' + c.sin + ' leídas sin huevos, ' + (c.sinLectura + c.desconocidas) + ' sin lectura'">
        <span class="con" [style.flex-grow]="c.con"></span><span class="sin" [style.flex-grow]="c.sin"></span><span class="falta" [style.flex-grow]="c.sinLectura + c.desconocidas"></span>
      </div>
      <ul class="claves">
        <li><i class="con"></i><b class="cifra">{{ c.con }}</b> con huevos</li>
        <li><i class="sin"></i><b class="cifra">{{ c.sin }}</b> sin huevos</li>
        <li><i class="falta"></i><b class="cifra">{{ c.sinLectura + c.desconocidas }}</b> {{ c.desconocidas ? 'sin lectura conocida' : 'sin lectura' }}</li>
      </ul>
      @if (c.delEquipo) {
        <p class="equipo">Incluye {{ c.delEquipo }} {{ c.delEquipo === 1 ? 'registrada' : 'registradas' }} por el equipo.</p>
      }
    }
    @for (g of grupos(); track g.severidad) {
      <section>
        @if (g.severidad; as s) {
          <h3><app-chip-severidad [severidad]="s" /><span>{{ g.rango }}</span></h3>
        }
        <ol>
          @for (p of g.filas; track p.id) {
            <li>
              <button type="button" class="fila" [class.elegida]="p.id === elegida()" [attr.aria-pressed]="p.id === elegida()" (click)="elegir.emit(p.id)">
                <span class="sitio"><strong>{{ limpio(p.barrio) }}</strong><span>{{ p.canton }}, {{ corto(p.id) }}</span></span>
                <span class="cifra huevos">{{ p.huevos }}</span>
              </button>
            </li>
          }
        </ol>
      </section>
    }
    @if (lista().length > corta) {
      <button type="button" class="mas" (click)="todas.set(!todas())">{{ todas() ? 'Ver solo las primeras' : 'Ver las ' + lista().length + ' con huevos' }}</button>
    }
  `,
  styles: `
    :host { display: block; }
    p { margin: 0; }
    .periodo { color: var(--suave); }
    h2 { margin: var(--espacio-2) 0; font-size: var(--letra-cifra-s); line-height: 1.12; text-wrap: balance; }
    .porque { line-height: 1.45; }
    .parte { display: flex; gap: var(--espacio-1); height: 10px; margin-top: var(--espacio-4); }
    .parte span { min-width: 0; border-radius: var(--radio-s); transition: flex-grow 520ms cubic-bezier(0.16, 1, 0.3, 1); }
    .con { background: var(--parte-3); }
    .sin { background: var(--parte-0); }
    .falta { background: var(--trama); }
    .espera { flex: 1; background: var(--hundido); }
    .claves { display: flex; flex-wrap: wrap; gap: var(--espacio-1) var(--espacio-4); margin: var(--espacio-2) 0 0; padding: 0; list-style: none; color: var(--suave); font-size: var(--letra-detalle); }
    .claves li { display: inline-flex; align-items: center; gap: var(--espacio-1); }
    .claves i { width: 10px; height: 10px; border-radius: var(--radio-s); }
    .claves .cifra { color: var(--titulo); font-weight: 700; }
    .equipo { margin-top: var(--espacio-1); color: var(--suave); font-size: var(--letra-detalle); line-height: 1.45; }
    section { margin-top: var(--espacio-4); }
    h3 { display: flex; align-items: baseline; justify-content: space-between; margin: 0; padding-bottom: var(--espacio-1); border-bottom: 1px solid var(--borde); font-size: var(--letra-detalle); }
    h3 span { color: var(--suave); font-weight: 400; }
    ol { margin: 0; padding: 0; list-style: none; }
    .fila { display: flex; align-items: center; justify-content: space-between; gap: var(--espacio-3); width: calc(100% + var(--espacio-4)); min-height: 52px; margin: 0 calc(var(--espacio-2) * -1); padding: var(--espacio-1) var(--espacio-2); border: 0; border-radius: var(--radio-s); background: transparent; color: inherit; text-align: left; font-weight: 400; }
    .fila:hover, .fila.elegida { background: var(--acento-fondo); }
    .sitio { display: flex; flex-direction: column; min-width: 0; line-height: 1.3; }
    .sitio strong { color: var(--titulo); font-weight: 600; }
    .sitio span { overflow: hidden; color: var(--suave); font-size: var(--letra-detalle); text-overflow: ellipsis; white-space: nowrap; }
    .huevos { color: var(--titulo); font-size: var(--letra-seccion); font-weight: 600; }
    .mas { width: 100%; margin-top: var(--espacio-3); }
  `,
})
export class Prioridades {
  readonly lista = input.required<Prioridad[]>();
  readonly cuentas = input.required<Cuentas>();
  /** Aún no llega el registro de lecturas: lo que falta por saber no se cuenta como cero. */
  readonly contando = input(false);
  readonly umbrales = input<Umbrales | null>(null);
  readonly periodo = input.required<string>();
  /** «de la provincia» o «de Pasaje». */
  /** Una semana ya pasada no dice por dónde empezar hoy. */
  readonly pasado = input(false);
  readonly lugar = input.required<string>();
  /** Lo que se dice cuando no hay ninguna con huevos. */
  readonly vacio = input.required<string>();
  readonly elegida = input<string | null>(null);
  readonly elegir = output<string>();

  protected readonly limpio = quitarSufijoSimulado;
  protected readonly corta = CORTA;
  protected readonly corto = codigoCorto;
  protected readonly todas = signal(false);
  protected readonly total = computed(() => {
    const c = this.cuentas();
    return c.con + c.sin + c.sinLectura + c.desconocidas;
  });
  protected readonly grupos = computed(() => {
    const u = this.umbrales();
    const visibles = this.todas() ? this.lista() : this.lista().slice(0, CORTA);
    const rango = (s: Severidad | null) => (!u || !s ? '' : { ALTA: `${u.alta} huevos o más`, MEDIA: `${u.media} a ${u.alta - 1} huevos`, BAJA: `menos de ${u.media} huevos` }[s]);
    return (['ALTA', 'MEDIA', 'BAJA', null] as const)
      .map((severidad) => ({ severidad, rango: rango(severidad), filas: visibles.filter((p) => p.severidad === severidad) }))
      .filter((g) => g.filas.length);
  });
}
