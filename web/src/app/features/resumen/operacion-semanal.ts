import { Component, computed, inject, signal } from '@angular/core';
import { semanaEpi } from '../../core/semana';
import { Simulado } from '../../core/simulado';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Barra, Barras } from '../../ui/graficos/barras';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import type { EstadoDatos } from '../../ui/tarjeta-indicador';
import { OperacionApi, Origen } from './operacion-api';

const SEMANA_MS = 7 * 86_400_000;
/** La actual y las 4 anteriores, el mismo rango que admite la API. */
const SEMANAS = 5;
const numero = new Intl.NumberFormat('es-EC', { maximumFractionDigits: 2 });

interface Semana {
  id: string;
  numero: number;
  texto: string;
}

function semanas(ahora = new Date()): Semana[] {
  const actual = semanaEpi(ahora).inicio.getTime();
  return Array.from({ length: SEMANAS }, (_, i) => {
    const { anio, semana } = semanaEpi(new Date(actual - i * SEMANA_MS));
    const id = `${anio}-${String(semana).padStart(2, '0')}`;
    return { id, numero: semana, texto: `Semana ${semana}${i === 0 ? ' (actual)' : ''}` };
  });
}

/** Semana elegida y datos de una tarjeta; cada una carga y falla por su cuenta. */
class Consulta<T> {
  private turno = 0;
  readonly semana;
  readonly datos = signal<T | 'cargando' | 'error'>('cargando');

  constructor(
    readonly opciones: Semana[],
    private readonly pedir: (semana: string) => Promise<T>,
    private readonly sinLecturas: (datos: T) => boolean,
  ) {
    this.semana = signal(opciones[0]);
    void this.cargar();
  }

  readonly valor = computed(() => {
    const d = this.datos();
    return d === 'cargando' || d === 'error' ? null : (d as T);
  });

  readonly estado = computed<EstadoDatos>(() => {
    const d = this.datos();
    if (d === 'cargando') return 'cargando';
    if (d === 'error') return 'error';
    return this.sinLecturas(d as T) ? 'vacio' : 'ok';
  });

  /** La anterior a la elegida, si todavía está en el selector. */
  readonly anterior = computed(() => this.opciones[this.opciones.indexOf(this.semana()) + 1]);

  elegir(id: string): void {
    const semana = this.opciones.find((o) => o.id === id);
    if (!semana) return;
    this.semana.set(semana);
    void this.cargar();
  }

  async cargar(): Promise<void> {
    const turno = ++this.turno;
    this.datos.set('cargando');
    try {
      const datos = await this.pedir(this.semana().id);
      // Si mientras tanto se eligió otra semana, esta respuesta ya no vale
      if (turno === this.turno) this.datos.set(datos);
    } catch {
      if (turno === this.turno) this.datos.set('error');
    }
  }

  tituloVacio(cosa: 'lecturas' | 'reportes'): string {
    const s = this.semana();
    return s === this.opciones[0] ? `Sin ${cosa} esta semana` : `Sin ${cosa} en la semana ${s.numero}`;
  }
}

/** Ranking por IPO, cobertura y participación de la operación de campo, por semana. */
@Component({
  selector: 'app-operacion-semanal',
  imports: [Barras, EstadoVacio, TarjetaGrafico],
  template: `
    @let r = vistaRanking();
    <app-tarjeta-grafico titulo="Zonas por positividad (IPO)" fuente="Inspecciones de ovitrampas (epi-service)" [simulado]="r.simulado" [imagen]="false" [estado]="ranking.estado()" [nota]="r.nota" [tabla]="r.tabla" (reintentar)="ranking.cargar()">
      <select cabecera aria-label="Semana del ranking" (change)="ranking.elegir($any($event.target).value)">
        @for (s of ranking.opciones; track s.id) {
          <option [value]="s.id" [selected]="s === ranking.semana()">{{ s.texto }}</option>
        }
      </select>
      <app-barras [filas]="r.barras" [maximo]="100" />
      @if (r.sinLecturas) {
        <p class="suave">Sin lecturas (no cuentan como 0 %): {{ r.sinLecturas }}</p>
      }
      <app-estado-vacio vacio [titulo]="ranking.tituloVacio('lecturas')">
        @if (ranking.anterior(); as a) {
          <button type="button" (click)="ranking.elegir(a.id)">Ver la semana {{ a.numero }}</button>
        }
      </app-estado-vacio>
    </app-tarjeta-grafico>

    @let c = vistaCobertura();
    <app-tarjeta-grafico titulo="Cobertura de ovitrampas" fuente="Inspecciones frente a ovitrampas activas (inspection-service)" [simulado]="true" [imagen]="false" [estado]="cobertura.estado()" [descripcion]="c.descripcion" [nota]="c.nota" [tabla]="c.tabla" (reintentar)="cobertura.cargar()">
      <select cabecera aria-label="Semana de la cobertura" (change)="cobertura.elegir($any($event.target).value)">
        @for (s of cobertura.opciones; track s.id) {
          <option [value]="s.id" [selected]="s === cobertura.semana()">{{ s.texto }}</option>
        }
      </select>
      <app-barras [filas]="c.barras" [maximo]="100" />
      <app-estado-vacio vacio [titulo]="cobertura.tituloVacio('lecturas')">
        @if (cobertura.anterior(); as a) {
          <button type="button" (click)="cobertura.elegir(a.id)">Ver la semana {{ a.numero }}</button>
        }
      </app-estado-vacio>
    </app-tarjeta-grafico>

    @let p = vistaParticipacion();
    <app-tarjeta-grafico titulo="Ciudadanos que reportan" fuente="Reportes ciudadanos, personas distintas (inspection-service)" [simulado]="p.simulado" [imagen]="false" [estado]="participacion.estado()" [nota]="p.nota" (reintentar)="participacion.cargar()">
      <select cabecera aria-label="Semana de la participación" (change)="participacion.elegir($any($event.target).value)">
        @for (s of participacion.opciones; track s.id) {
          <option [value]="s.id" [selected]="s === participacion.semana()">{{ s.texto }}</option>
        }
      </select>
      @if (participacion.valor(); as v) {
        <p><span class="valor cifra">{{ v.unicos }}</span> {{ v.unicos === 1 ? 'persona' : 'personas' }} en la semana {{ participacion.semana().numero }}{{ v.aproximado ? ' (aproximado)' : '' }}</p>
        <p class="suave">Semana anterior: {{ v.semana_anterior.unicos }}</p>
        <p class="suave">Últimas 4 semanas: {{ v.ultimas_4_semanas }}</p>
      }
      <app-estado-vacio vacio [titulo]="participacion.tituloVacio('reportes')">
        @if (participacion.anterior(); as a) {
          <button type="button" (click)="participacion.elegir(a.id)">Ver la semana {{ a.numero }}</button>
        }
      </app-estado-vacio>
    </app-tarjeta-grafico>
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--espacio-4); margin-top: var(--espacio-4); }
    @media (max-width: 1150px) { :host { grid-template-columns: minmax(0, 1fr); } }
    p { margin: 0; }
    .valor { font-size: var(--letra-cifra); font-weight: 600; line-height: 1.1; color: var(--titulo); }
  `,
})
export class OperacionSemanal {
  private readonly api = inject(OperacionApi);
  private readonly simulado = inject(Simulado);
  private readonly nombres = signal<Record<string, string>>({});
  private readonly opciones = semanas();

  protected readonly ranking = new Consulta(this.opciones, this.api.ranking, (d) => !d.zonas.length);
  protected readonly cobertura = new Consulta(this.opciones, this.api.cobertura, (d) => !d.total.visitadas);
  protected readonly participacion = new Consulta(this.opciones, this.api.participacion, (d) => !d.unicos);

  constructor() {
    void this.cargarNombres();
  }

  /** Si fallan los nombres, se muestran los ids. */
  private async cargarNombres(): Promise<void> {
    try {
      this.nombres.set(Object.fromEntries((await this.api.zonas()).map((z) => [z.id, z.nombre])));
    } catch {
      // las tarjetas siguen con el id
    }
  }

  private nombre(id: string, dado?: string | null): string {
    return this.simulado.nombre(dado || this.nombres()[id] || id);
  }

  /** « · origen X»; con la etiqueta oculta solo se dice cuando el dato es de campo. */
  private origen(origen: Origen): string {
    return this.simulado.visible() || origen === 'CAMPO' ? ` · origen ${origen}` : '';
  }

  private nota(con: string | undefined): string {
    return con === 'mongodb' ? 'Calculado desde MongoDB: Redis no responde.' : '';
  }

  protected readonly vistaRanking = computed(() => {
    const d = this.ranking.valor();
    const zonas = d?.zonas ?? [];
    const barras: Barra[] = zonas.map((z) => ({
      nombre: this.nombre(z.zona_id, z.zona_nombre),
      valor: z.indice_positividad,
      texto: `${numero.format(z.indice_positividad)} %`,
      detalle: `${z.ovitrampas_leidas} ${z.ovitrampas_leidas === 1 ? 'ovitrampa leída' : 'ovitrampas leídas'}, ${z.ovitrampas_positivas} ${z.ovitrampas_positivas === 1 ? 'positiva' : 'positivas'}${this.origen(z.origen)}`,
    }));
    return {
      barras,
      sinLecturas: (d?.sin_lecturas ?? []).map((z) => this.nombre(z.zona_id, z.zona_nombre)).join(', '),
      simulado: zonas.some((z) => z.origen !== 'CAMPO'),
      nota: this.nota(d?.calculado_con),
      tabla: {
        columnas: ['Zona', 'IPO (%)', 'Leídas', 'Positivas'],
        filas: zonas.map((z, i) => [barras[i].nombre, z.indice_positividad, z.ovitrampas_leidas, z.ovitrampas_positivas]),
      },
    };
  });

  protected readonly vistaCobertura = computed(() => {
    const d = this.cobertura.valor();
    const zonas = (d?.zonas ?? []).map((z) => ({ ...z, nombre: this.nombre(z.zona_id) }));
    return {
      descripcion: d ? `${d.total.visitadas} de ${d.total.activas} ovitrampas visitadas (${numero.format(d.total.porcentaje ?? 0)} %).` : '',
      barras: zonas.map((z): Barra => ({ nombre: z.nombre, valor: z.porcentaje ?? 0, texto: `${z.visitadas} de ${z.activas}` })),
      nota: this.nota(d?.calculado_con),
      tabla: {
        columnas: ['Zona', 'Visitadas', 'Activas'],
        filas: zonas.map((z) => [z.nombre, z.visitadas, z.activas]),
      },
    };
  });

  protected readonly vistaParticipacion = computed(() => {
    const d = this.participacion.valor();
    return { simulado: !!d?.origen && d.origen !== 'CAMPO', nota: this.nota(d?.calculado_con) };
  });
}
