import { Component, DestroyRef, ElementRef, afterNextRender, computed, inject, input, signal, viewChild } from '@angular/core';
import { Columna, columnas } from './linea';
import { diasDeLaSemana, domingoDeHoy, entero, menosSegura } from './respuesta';
import { DatosLinea } from './tipos';

const IZQUIERDA = 40;
const DERECHA = 12;
const ARRIBA = 52;
const ABAJO = 48;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** Un paso «redondo» para que el eje tenga de tres a cinco marcas. */
const pasoRedondo = (maximo: number) => [1, 2, 5, 10, 20, 25, 50, 100, 200, 250, 500, 1000, 2500, 5000].find((p) => maximo / p <= 5) ?? 10_000;

/** Casos por semana: lo publicado, en trazo firme; lo estimado, en su propia zona, con línea cortada y margen. */
@Component({
  selector: 'app-linea-tiempo',
  template: `
    @let g = dibujo();
    <ul class="leyenda">
      <li><svg width="28" height="12" aria-hidden="true"><line class="confirmado" x1="0" x2="28" y1="6" y2="6" /><circle class="lleno" cx="14" cy="6" r="3.5" /></svg>Casos reales, confirmados</li>
      <li><svg width="28" height="12" aria-hidden="true"><line class="preliminar" x1="0" x2="28" y1="6" y2="6" /><circle class="hueco" cx="14" cy="6" r="3.5" /></svg>Casos reales sin confirmar, aún pueden cambiar</li>
      <li><svg width="28" height="12" aria-hidden="true"><line class="modelo" x1="0" x2="28" y1="6" y2="6" /></svg>Estimado por el sistema</li>
      <li><svg width="28" height="12" aria-hidden="true"><rect class="banda" width="28" height="12" /></svg>Margen: 8 de cada 10 veces cae aquí</li>
      @if (g.lejana) {
        <li><svg width="28" height="12" aria-hidden="true"><rect class="banda lejana" width="28" height="12" /><rect width="28" height="12" fill="url(#menos-seguro)" /></svg>Menos seguro: lejos del último dato</li>
      }
      @if (g.sin; as s) {
        <!-- En el teléfono la franja no da para el rótulo: lo dice la leyenda -->
        @if (s.ancho < 66) {
          <li><svg width="28" height="12" aria-hidden="true"><rect width="28" height="12" fill="url(#sin-pronostico)" /></svg>Sin pronóstico</li>
        }
      }
    </ul>
    <div #marco class="marco" tabindex="0" role="group" aria-label="Casos por semana. Con las flechas izquierda y derecha se recorren las semanas." (pointermove)="senalar($event)" (pointerdown)="senalar($event)" (pointerleave)="activa.set(null)" (blur)="activa.set(null)" (keydown)="mover($event)">
      <svg [attr.width]="ancho()" [attr.height]="alto()" aria-hidden="true" focusable="false">
        <defs>
          <pattern id="sin-pronostico" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="raya" x1="0" x2="0" y1="0" y2="8" /></pattern>
          <pattern id="menos-seguro" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><line class="raya" x1="0" x2="0" y1="0" y2="5" /></pattern>
        </defs>
        @if (g.zona; as z) {
          <rect class="zona" [attr.x]="z.x" y="0" [attr.width]="z.ancho" [attr.height]="g.base" />
          <text class="rotulo fin" [attr.x]="z.x - (z.ancho < 90 ? 24 : 10)" y="20">Casos reales</text>
          <text class="rotulo estimado" [class.fin]="z.ancho < 90" [attr.x]="z.ancho < 90 ? z.x + z.ancho : z.x + 10" y="20">Estimado</text>
          @if (g.sin) {
            <text class="rotulo estimado" [class.fin]="z.ancho < 90" [attr.x]="z.ancho < 90 ? z.x + z.ancho : z.x + 10" y="36">ya vencido</text>
          }
        }
        @if (g.sin; as s) {
          <rect class="sin" [attr.x]="s.x" y="0" [attr.width]="s.ancho" [attr.height]="g.base" fill="url(#sin-pronostico)" />
          @if (s.ancho >= 66) {
            <text class="hueco-texto fin" [attr.x]="ancho() - derecha" y="20">Sin</text>
            <text class="hueco-texto fin" [attr.x]="ancho() - derecha" y="36">pronóstico</text>
          }
        }
        @if (g.lejana; as l) {
          <line class="desde-lejos" [attr.x1]="l.x" [attr.x2]="l.x" [attr.y1]="arriba" [attr.y2]="g.base" />
          <!-- En pantallas angostas chocaría con «Casos reales»: la leyenda ya lo dice -->
          @if (ancho() >= 480) { <text class="rotulo estimado fin" [attr.x]="ancho() - derecha" [attr.y]="g.sin ? 52 : 36">menos seguro</text> }
        }
        @for (m of g.marcas; track m.valor) {
          <line class="rejilla" [attr.x1]="izquierda" [attr.x2]="ancho() - derecha" [attr.y1]="m.y" [attr.y2]="m.y" />
          <text class="eje fin" [attr.x]="izquierda - 8" [attr.y]="m.y + 4">{{ m.valor }}</text>
        }
        @if (g.hoy !== null) {
          <line class="hoy" [attr.x1]="g.hoy" [attr.x2]="g.hoy" [attr.y1]="arriba" [attr.y2]="g.base" />
        }
        <g class="estimacion" [class.vencida]="g.sin">
          <path class="banda" [attr.d]="g.banda" />
          @if (g.lejana; as l) {
            <path class="banda lejana" [attr.d]="l.banda" />
            <!-- El relleno va en el propio elemento: la regla de estilo de los trazos anularía el atributo -->
            <path class="rayado" [attr.d]="l.banda" style="fill: url(#menos-seguro)" />
          }
          <path class="modelo" [attr.d]="g.modelo" />
        </g>
        <g class="publicado">
          <path class="area" [attr.d]="g.area" />
          <path class="preliminar" [attr.d]="g.preliminar" />
          <path class="confirmado" [attr.d]="g.confirmado" />
        </g>
        @if (cursor(); as c) {
          <line class="cursor" [attr.x1]="c.x" [attr.x2]="c.x" [attr.y1]="arriba" [attr.y2]="g.base" />
        }
        @for (p of g.puntos; track p.clave) {
          <circle [attr.class]="p.clase" [class.grande]="p.i === activa()" [attr.cx]="p.x" [attr.cy]="p.y" r="3.5" />
        }
        @for (r of g.rotulos; track r.clave) {
          <text class="valor" [class.estimado]="r.estimado" [attr.x]="r.x" [attr.y]="r.y">{{ r.texto }}</text>
        }
        @for (e of g.ejeX; track e.x) {
          <text class="eje" [class.fuerte]="e.hoy" [attr.x]="e.x" [attr.y]="g.base + 20">{{ e.texto }}</text>
        }
        @for (e of g.segunda; track e.x) {
          <text class="eje" [class.fuerte]="e.hoy" [attr.x]="e.x" [attr.y]="g.base + 38">{{ e.texto }}</text>
        }
        <text class="eje fin" [attr.x]="izquierda - 8" [attr.y]="g.base + 20">sem.</text>
      </svg>
      @if (cursor(); as c) {
        <div class="ficha" [class.izquierda]="c.izquierda" [style.left.px]="c.x">
          <p><strong>Semana {{ c.semana }}</strong><span>{{ c.dias }}</span></p>
          @for (f of c.filas; track f.nombre) {
            <p class="dato"><strong>{{ f.valor }}</strong><span>{{ f.nombre }}</span></p>
          }
        </div>
      }
    </div>
    <p class="solo-lectores" aria-live="polite">{{ cursor()?.lectura }}</p>
  `,
  styles: `
    :host { display: block; min-width: 0; }
    .leyenda { display: flex; flex-wrap: wrap; gap: var(--espacio-2) var(--espacio-5); margin: 0 0 var(--espacio-4); padding: 0; list-style: none; color: var(--suave); }
    .leyenda li { display: flex; align-items: center; gap: var(--espacio-2); }
    .marco { position: relative; touch-action: pan-y; border-radius: var(--radio-s); }
    .marco > svg { display: block; overflow: visible; }
    text { fill: var(--suave); font-size: var(--letra-detalle); text-anchor: middle; }
    .fin { text-anchor: end; }
    .rotulo { font-family: var(--fuente-titulo); font-size: var(--letra-cuerpo); font-weight: 600; paint-order: stroke; stroke: var(--superficie); stroke-width: 4px; stroke-linejoin: round; }
    .hueco-texto { font-weight: 600; paint-order: stroke; stroke: var(--superficie); stroke-width: 4px; stroke-linejoin: round; }
    .rotulo.estimado { fill: var(--acento-texto); }
    .rotulo.estimado:not(.fin) { text-anchor: start; }
    .valor { fill: var(--titulo); font-size: var(--letra-cuerpo); font-weight: 700; paint-order: stroke; stroke: var(--superficie); stroke-width: 4px; stroke-linejoin: round; }
    .valor.fin { text-anchor: end; }
    .valor.estimado { fill: var(--acento-texto); }
    .fuerte { fill: var(--titulo); font-weight: 700; }
    path, line { fill: none; }
    .rejilla { stroke: var(--borde); }
    .zona { fill: var(--est-zona); }
    .raya { stroke: var(--borde-control); stroke-width: 1.5; opacity: 0.5; }
    .area { fill: var(--est-real); }
    .confirmado { stroke: var(--titulo); stroke-width: 2.5; stroke-linejoin: round; }
    .preliminar { stroke: var(--est-preliminar); stroke-width: 2; stroke-linejoin: round; }
    .lleno { fill: var(--titulo); }
    .hueco { fill: var(--superficie); stroke: var(--est-preliminar); stroke-width: 2; }
    .banda { fill: var(--est-banda); }
    .banda.lejana { opacity: 0.45; }
    .desde-lejos { stroke: var(--borde-control); stroke-dasharray: 3 3; }
    .vencida { opacity: 0.55; }
    .modelo { stroke: var(--serie-1); stroke-width: 2.5; stroke-dasharray: 6 5; stroke-linecap: round; }
    .previsto { fill: var(--superficie); stroke: var(--serie-1); stroke-width: 2.5; }
    .previsto.pasada, .previsto.previa { stroke-width: 1.5; opacity: 0.7; }
    circle { transition: r 140ms ease; }
    .grande { r: 6px; opacity: 1; }
    .hoy { stroke: var(--acento-texto); stroke-width: 1.5; }
    .cursor { stroke: var(--borde-control); }
    .ficha { position: absolute; top: var(--espacio-7); display: grid; gap: var(--espacio-1); width: max-content; max-width: 290px; margin-left: var(--espacio-3); padding: var(--espacio-3) var(--espacio-4); border: 1px solid var(--borde); border-radius: var(--radio-s); background: var(--superficie); box-shadow: var(--sombra-alta); pointer-events: none; }
    .ficha.izquierda { margin-left: calc(var(--espacio-3) * -1); translate: -100% 0; }
    .ficha p { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 var(--espacio-2); margin: 0; }
    .ficha span { color: var(--suave); font-size: var(--letra-detalle); }
    .ficha .dato { flex-wrap: nowrap; }
    .dato strong { color: var(--titulo); font-size: var(--letra-subtitulo); }
    /* Primero se dibuja lo que pasó y después se abre lo que se espera. Una sola vez */
    .publicado { animation: correr 700ms cubic-bezier(0.3, 0.7, 0.2, 1) both; }
    .estimacion { animation: correr 800ms cubic-bezier(0.16, 1, 0.3, 1) 480ms both; }
    .zona { animation: aparecer 500ms ease 420ms both; }
    @keyframes correr { from { clip-path: inset(0 100% 0 0); } to { clip-path: inset(0 0 0 0); } }
    @keyframes aparecer { from { opacity: 0; } }
  `,
})
export class LineaTiempo {
  readonly datos = input.required<DatosLinea>();
  /** Cuántas semanas publicadas se ven. */
  readonly pasadas = input(26);
  readonly fecha = input(new Date());
  protected readonly izquierda = IZQUIERDA;
  protected readonly derecha = DERECHA;
  protected readonly arriba = ARRIBA;
  private readonly marco = viewChild.required<ElementRef<HTMLElement>>('marco');
  protected readonly ancho = signal(1000);
  protected readonly alto = computed(() => (this.ancho() < 640 ? 320 : 400));
  protected readonly activa = signal<number | null>(null);
  private readonly hoy = computed(() => domingoDeHoy(this.fecha()));
  private readonly cols = computed(() => columnas(this.datos(), { pasadas: this.ancho() < 640 ? Math.min(12, this.pasadas()) : this.pasadas(), hasta: this.hoy() }));

  constructor() {
    const destruir = inject(DestroyRef);
    afterNextRender(() => {
      const el = this.marco().nativeElement;
      const medir = () => el.clientWidth && this.ancho.set(el.clientWidth);
      medir();
      if (typeof ResizeObserver === 'undefined') return;
      const ojo = new ResizeObserver(medir);
      ojo.observe(el);
      destruir.onDestroy(() => ojo.disconnect());
    });
  }

  private readonly escala = computed(() => {
    const cols = this.cols();
    const paso = (this.ancho() - IZQUIERDA - DERECHA) / Math.max(1, cols.length);
    const mayor = Math.max(1, ...cols.map((c) => Math.max(c.observado?.casos ?? 0, c.previsto?.superior ?? 0)));
    const salto = pasoRedondo(mayor);
    const maximo = Math.ceil(mayor / salto) * salto;
    const base = this.alto() - ABAJO;
    return { paso, salto, maximo, base, x: (i: number) => IZQUIERDA + (i + 0.5) * paso, y: (v: number) => ARRIBA + (1 - v / maximo) * (base - ARRIBA) };
  });

  protected readonly dibujo = computed(() => {
    const d = this.datos();
    const cols = this.cols();
    const { paso, salto, maximo, base, x, y } = this.escala();
    const hoy = this.hoy();
    // Con la letra más grande caben menos rótulos: antes de pisarse, se quitan
    const letra = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
    const xy = (i: number, v: number) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
    const linea = (puntos: string[]) => (puntos.length ? `M${puntos.join('L')}` : '');
    const serie = (valor: (c: Columna) => number | undefined) => cols.flatMap((c, i) => (valor(c) === undefined ? [] : [xy(i, valor(c)!)]));

    const origen = cols.findIndex((c) => c.fecha === d.ultimaSemanaConfirmada?.fechaInicio);
    const desdeOrigen = origen >= 0 ? [xy(origen, cols[origen].observado?.casos ?? 0)] : [];
    const previstas = cols.flatMap((c, i) => (c.previsto ? [{ i, p: c.previsto }] : []));
    const area = (tramo: typeof previstas, desde: string[]) =>
      tramo.length
        ? `${linea([...desde, ...tramo.map(({ i, p }) => xy(i, p.superior))])}L${[...tramo].reverse().map(({ i, p }) => xy(i, p.inferior)).join('L')}${desde.length ? `L${desde[0]}` : ''}Z`
        : '';
    // Las semanas lejanas van aparte, más tenues y rayadas; arrancan donde acaban las otras
    const corte = previstas.findIndex(({ p }) => menosSegura(p));
    const banda = area(corte < 0 ? previstas : previstas.slice(0, corte), desdeOrigen);
    const lejana =
      corte < 0
        ? null
        : {
            banda: area(previstas.slice(Math.max(0, corte - 1)), corte === 0 ? desdeOrigen : []),
            x: x(previstas[corte].i) - paso / 2,
          };
    const confirmadas = serie((c) => (c.observado && !c.observado.preliminar ? c.observado.casos : undefined));
    const preliminares = serie((c) => (c.observado?.preliminar ? c.observado.casos : undefined));
    const observadas = cols.flatMap((c, i) => (c.observado ? [i] : []));

    const puntos = cols.flatMap((c, i) => {
      const salida: { clave: string; clase: string; x: number; y: number; i: number }[] = [];
      if (c.previsto) salida.push({ clave: `p${c.fecha}`, clase: `previsto ${!c.futura ? 'previa' : c.fecha < hoy ? 'pasada' : ''}`.trim(), x: x(i), y: y(c.previsto.casos), i });
      if (c.observado) salida.push({ clave: `o${c.fecha}`, clase: c.observado.preliminar ? 'hueco' : 'lleno', x: x(i), y: y(c.observado.casos), i });
      return salida;
    });
    const ultima = observadas.at(-1);
    const rotulos = [
      ...(ultima === undefined ? [] : [{ clave: 'real', x: x(ultima), y: y(cols[ultima].observado!.casos) - 12, texto: entero(cols[ultima].observado!.casos), estimado: false }]),
      ...cols.flatMap((c, i) => (c.futura && c.previsto && (paso > 26 * letra || c.fecha === hoy) ? [{ clave: c.fecha, x: x(i), y: y(c.previsto.casos) - 12, texto: entero(c.previsto.casos), estimado: true }] : [])),
    ];

    const primera = cols.findIndex((c) => c.futura);
    const fin = cols.map((c) => c.futura).lastIndexOf(true);
    const iHoy = cols.findIndex((c) => c.fecha === hoy);
    const pasaron = cols.flatMap((c, i) => (c.futura && c.fecha < hoy ? [i] : []));
    // «ya pasó» va centrado en sus semanas: si no cabe antes de «hoy», no se pone
    const medioPasado = pasaron.length ? (pasaron[0] + pasaron.at(-1)!) / 2 : 0;
    const cabePasado = pasaron.length > 0 && (iHoy < 0 || (iHoy - medioPasado) * paso >= 58 * letra);
    const cada = Math.max(1, Math.ceil((34 * letra) / paso));
    const sinPronostico = primera >= 0 && fin < cols.length - 1;
    return {
      base,
      marcas: Array.from({ length: maximo / salto + 1 }, (_, n) => ({ valor: n * salto, y: y(n * salto) })),
      banda,
      lejana,
      confirmado: linea(confirmadas),
      preliminar: linea(preliminares.length ? [...confirmadas.slice(-1), ...preliminares] : []),
      modelo: linea([...desdeOrigen, ...previstas.map(({ i, p }) => xy(i, p.casos))]),
      area: observadas.length ? `M${x(observadas[0]).toFixed(1)} ${base}L${observadas.map((i) => xy(i, cols[i].observado!.casos)).join('L')}L${x(observadas.at(-1)!).toFixed(1)} ${base}Z` : '',
      puntos,
      rotulos,
      zona: primera >= 0 ? { x: IZQUIERDA + primera * paso, ancho: (fin - primera + 1) * paso } : null,
      sin: sinPronostico ? { x: IZQUIERDA + (fin + 1) * paso, ancho: (cols.length - fin - 1) * paso } : null,
      hoy: iHoy >= 0 ? x(iHoy) : null,
      ejeX: cols.flatMap((c, i) => {
        const ancla = iHoy >= 0 ? iHoy : cols.length - 1;
        const cerca = primera >= 0 && i >= primera;
        return (cerca && paso >= 20 * letra) || Math.abs(ancla - i) % Math.max(cada, cerca ? cada : 4) === 0 ? [{ x: x(i), texto: String(c.semana), hoy: i === iHoy }] : [];
      }),
      segunda: [
        ...cols.flatMap((c, i) => {
          const mes = Number(c.fecha.slice(5, 7)) - 1;
          const estrena = i === 0 || Number(cols[i - 1].fecha.slice(5, 7)) - 1 !== mes;
          return estrena && i > 0 && (primera < 0 || i < primera - 1) ? [{ x: x(i), texto: MESES[mes], hoy: false }] : [];
        }),
        ...(cabePasado ? [{ x: (x(pasaron[0]) + x(pasaron.at(-1)!)) / 2, texto: pasaron.length > 1 ? 'ya pasaron' : 'ya pasó', hoy: false }] : []),
        ...(iHoy >= 0 ? [{ x: x(iHoy), texto: 'hoy', hoy: true }] : []),
      ],
    };
  });

  protected readonly cursor = computed(() => {
    const i = this.activa();
    const c = i === null ? undefined : this.cols()[i];
    if (!c) return null;
    const filas = [
      ...(c.observado ? [{ valor: entero(c.observado.casos), nombre: c.observado.preliminar ? 'casos publicados, sin confirmar' : 'casos confirmados' }] : []),
      ...(c.previsto ? [{ valor: entero(c.previsto.casos), nombre: `estimados, entre ${entero(c.previsto.inferior)} y ${entero(c.previsto.superior)}${menosSegura(c.previsto) ? ', menos seguro' : ''}` }] : []),
    ];
    if (!filas.length) filas.push({ valor: 'Sin datos', nombre: 'esta semana no tiene cifra publicada ni pronóstico' });
    const dias = diasDeLaSemana(c.fecha);
    const cuando = c.futura && c.fecha < this.hoy() ? `${dias}, ya pasó` : dias;
    const x = this.escala().x(i!);
    return { x, izquierda: x > this.ancho() / 2, semana: c.semana, dias: cuando, filas, lectura: `Semana ${c.semana}, ${cuando}: ${filas.map((f) => `${f.valor} ${f.nombre}`).join('; ')}` };
  });

  protected senalar(e: PointerEvent): void {
    const { left } = this.marco().nativeElement.getBoundingClientRect();
    const i = Math.floor((e.clientX - left - IZQUIERDA) / this.escala().paso);
    this.activa.set(i >= 0 && i < this.cols().length ? i : null);
  }

  protected mover(e: KeyboardEvent): void {
    const n = this.cols().length;
    if (e.key === 'Escape') return this.activa.set(null);
    const paso = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!paso || !n) return;
    e.preventDefault();
    const enHoy = this.cols().findIndex((c) => c.fecha === this.hoy());
    this.activa.update((i) => (i === null ? (enHoy >= 0 ? enHoy : n - 1) : Math.min(n - 1, Math.max(0, i + paso))));
  }
}
