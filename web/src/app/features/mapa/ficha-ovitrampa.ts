import { Component, computed, inject, input, output } from '@angular/core';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
import { ChipSeveridad } from '../../ui/chip-severidad';
import { Icono } from '../../ui/icono';
import { codigoCorto } from './periodo';
import { Umbrales, severidad } from './simbologia';
import { EstadoLectura } from './tipos';

export interface SemanaTrampa {
  semana: number;
  estado: EstadoLectura;
  huevos: number;
}
export interface DatosTrampa {
  id: string;
  barrio: string;
  canton: string;
  lectura: EstadoLectura;
  huevos: number;
  fecha: string;
  historia: SemanaTrampa[];
  conFoco: boolean;
}

const DICHO: Record<EstadoLectura, string> = {
  'con-huevos': 'huevos en la última lectura con huevos',
  'sin-huevos': 'Leída sin huevos',
  'sin-lectura': 'Sin lectura en este periodo',
  desconocida: 'Sin lectura conocida',
};

/** Lo que se sabe de una ovitrampa y qué se puede hacer desde aquí. */
@Component({
  selector: 'app-ficha-ovitrampa',
  imports: [ChipSeveridad, Icono],
  template: `
    @let d = datos();
    <section class="ficha" aria-labelledby="ficha-trampa">
      <div class="titulo">
        <h2 id="ficha-trampa">{{ limpio(d.barrio) }}</h2>
        <button type="button" class="cerrar" aria-label="Cerrar la ficha" (click)="cerrar.emit()"><app-icono nombre="cerrar" /></button>
      </div>
      <p class="suave sitio" [title]="simulado.codigo(d.id)">{{ d.canton }}, {{ corto(d.id) }}</p>
      @if (d.lectura === 'con-huevos') {
        <p class="grande"><b class="cifra">{{ d.huevos }}</b> <span>huevos el {{ d.fecha }}</span></p>
        @if (sev(); as s) {
          <app-chip-severidad [severidad]="s" />
        }
      } @else {
        <p class="estado">{{ dicho[d.lectura] }}{{ d.fecha ? ' el ' + d.fecha : '' }}.</p>
      }
      <h3>Últimas {{ d.historia.length }} semanas</h3>
      <ol class="historia" [attr.aria-label]="resumen()">
        @for (s of barras(); track $index) {
          <li [title]="s.dicho"><span [class]="s.estado" [style.height.%]="s.alto"></span></li>
        }
      </ol>
      <div class="extremos" aria-hidden="true"><span>Semana {{ d.historia[0]?.semana }}</span><span>{{ d.historia.at(-1)?.semana }}</span></div>
      <p class="suave nota">{{ resumen() }}</p>
      <div class="botones">
        <button type="button" class="principal" (click)="acercar.emit()">{{ textoAcercar() }}</button>
        @if (d.conFoco) {
          <button type="button" (click)="radio.emit()">Viviendas alrededor</button>
        }
      </div>
    </section>
  `,
  styles: `
    :host { display: block; }
    p { margin: 0; }
    h3 { margin: var(--espacio-5) 0 var(--espacio-2); font-size: var(--letra-detalle); }
    .sitio { margin-bottom: var(--espacio-4); }
    .grande { display: flex; align-items: baseline; gap: var(--espacio-2); margin-bottom: var(--espacio-1); }
    .grande .cifra { color: var(--titulo); font-size: var(--letra-cifra); line-height: 1; }
    .estado { font-weight: 600; }
    .historia { display: flex; align-items: flex-end; gap: var(--espacio-1); height: 72px; margin: 0; padding: 0; border-bottom: 1px solid var(--borde-control); list-style: none; }
    .historia li { display: flex; flex: 1; align-items: flex-end; height: 100%; }
    .historia span { width: 100%; background: var(--serie-1); transform-origin: bottom; animation: crecer 520ms cubic-bezier(0.16, 1, 0.3, 1) both; }
    @keyframes crecer { from { transform: scaleY(0); } }
    .historia .sin-huevos { background: var(--parte-0); }
    .historia .sin-lectura, .historia .desconocida { background: var(--trama); opacity: 0.55; }
    .extremos { display: flex; justify-content: space-between; margin: var(--espacio-1) 0 var(--espacio-2); color: var(--suave); font-size: var(--letra-detalle); }
    .nota { font-size: var(--letra-detalle); line-height: 1.4; }
    @media (max-height: 800px) and (min-width: 50.0625em) {
      h3 { margin-top: var(--espacio-3); }
      .sitio { margin-bottom: var(--espacio-2); }
      .historia { height: 40px; }
    }
    .botones { display: flex; flex-direction: column; gap: var(--espacio-2); margin-top: var(--espacio-3); }
  `,
})
export class FichaOvitrampa {
  readonly datos = input.required<DatosTrampa>();
  readonly umbrales = input<Umbrales | null>(null);
  readonly textoAcercar = input('Acercar');
  readonly cerrar = output<void>();
  readonly acercar = output<void>();
  readonly radio = output<void>();

  protected readonly simulado = inject(Simulado);
  protected readonly limpio = quitarSufijoSimulado;
  protected readonly corto = codigoCorto;
  protected readonly dicho = DICHO;
  protected readonly sev = computed(() => severidad(this.datos().huevos, this.umbrales()));
  protected readonly barras = computed(() => {
    const max = Math.max(1, ...this.datos().historia.map((s) => s.huevos));
    return this.datos().historia.map((s) => ({
      estado: s.estado,
      alto: s.estado === 'con-huevos' ? Math.max(8, (s.huevos / max) * 100) : s.estado === 'sin-huevos' ? 4 : 100,
      dicho: `Semana ${s.semana}: ${s.estado === 'con-huevos' ? `${s.huevos} huevos` : DICHO[s.estado].toLowerCase().replace(' en este periodo', '')}`,
    }));
  });
  protected readonly resumen = computed(() => {
    const de = (e: EstadoLectura) => this.datos().historia.filter((s) => s.estado === e).length;
    const [con, sin, falta] = [de('con-huevos'), de('sin-huevos'), de('sin-lectura')];
    const semanas = (n: number) => `${n} ${n === 1 ? 'semana' : 'semanas'}`;
    return `Con huevos en ${semanas(con)}${sin ? `, sin huevos en ${semanas(sin)}` : ''}${falta ? ` y sin lectura en ${semanas(falta)}` : ''}.`;
  });
}
