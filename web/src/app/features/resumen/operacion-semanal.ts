import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Canton } from '../../core/canton';
import { PROVINCIA, delCanton } from '../../core/cantones';
import { semanaEpi } from '../../core/semana';
import { Simulado, quitarSufijoSimulado } from '../../core/simulado';
import { EstadoVacio } from '../../ui/estado-vacio';
import { Barra, Barras } from '../../ui/graficos/barras';
import { TarjetaGrafico } from '../../ui/tarjeta-grafico';
import type { EstadoDatos } from '../../ui/tarjeta-indicador';
import { Cifras, Cobertura, OperacionApi, Origen } from './operacion-api';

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
    <app-tarjeta-grafico titulo="Ovitrampas con huevos, por zona" fuente="lecturas de ovitrampas; de cada 100 leídas, cuántas tenían huevos (índice IPO)" [plegable]="true" [resumen]="r.resumen" [imagen]="false" [estado]="estadoDe(ranking)" [nota]="r.nota" [tabla]="r.tabla" (reintentar)="reintentar(ranking)">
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
    <app-tarjeta-grafico titulo="Cobertura de ovitrampas" fuente="ovitrampas activas y sus inspecciones" [plegable]="true" [resumen]="c.resumen" [imagen]="false" [estado]="estadoDe(cobertura)" [descripcion]="c.descripcion" [nota]="c.nota" [tabla]="c.tabla" (reintentar)="reintentar(cobertura)">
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
    <app-tarjeta-grafico titulo="Ciudadanos que reportan" fuente="reportes ciudadanos de toda la provincia, personas distintas" [plegable]="true" [resumen]="p.resumen" [imagen]="false" [estado]="participacion.estado()" [nota]="p.nota" (reintentar)="participacion.cargar()">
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
    :host { display: block; border-bottom: 1px solid var(--borde); }
    p { margin: 0; }
    .valor { font-size: var(--letra-cifra); font-weight: 600; line-height: 1.1; color: var(--titulo); }
  `,
})
export class OperacionSemanal {
  private readonly api = inject(OperacionApi);
  private readonly simulado = inject(Simulado);
  private readonly canton = inject(Canton).actual;
  private readonly zonas = signal<{ id: string; nombre: string; parroquia?: string }[] | 'cargando' | 'error'>('cargando');
  private readonly porId = computed(() => {
    const z = this.zonas();
    return new Map(typeof z === 'string' ? [] : z.map((x) => [x.id, x]));
  });
  private readonly opciones = semanas();

  protected readonly ranking = new Consulta(this.opciones, this.api.ranking, (d) => !this.delElegido(d.zonas).length);
  protected readonly cobertura = new Consulta(this.opciones, this.api.cobertura, (d) => !this.total(d).visitadas);
  protected readonly participacion = new Consulta(this.opciones, this.api.participacion, (d) => !d.unicos);

  /** Zonas con ovitrampas, según la última cobertura leída; `null` si aún no se sabe. */
  private readonly conOvitrampas = linkedSignal<Cobertura | null, Set<string> | null>({
    source: this.cobertura.valor,
    computation: (d, previo) => (d ? new Set(d.zonas.filter((z) => z.activas > 0).map((z) => z.zona_id)) : (previo?.value ?? null)),
  });

  constructor() {
    void this.cargarZonas();
  }

  /** Sin zonas, en la provincia se muestran los ids; en un cantón no se puede filtrar. */
  private async cargarZonas(): Promise<void> {
    this.zonas.set('cargando');
    try {
      this.zonas.set(await this.api.zonas());
    } catch {
      this.zonas.set('error');
    }
  }

  private nombre(id: string, dado?: string | null): string {
    return quitarSufijoSimulado(dado || this.porId().get(id)?.nombre || id);
  }

  /** Las zonas del cantón elegido, por su parroquia. */
  private delElegido<T extends { zona_id: string; parroquia?: string | null }>(filas: T[]): T[] {
    const elegido = this.canton();
    if (elegido.id === PROVINCIA) return filas;
    return filas.filter((f) => {
      const parroquia = this.porId().get(f.zona_id)?.parroquia ?? f.parroquia;
      return !!parroquia && delCanton(elegido, parroquia);
    });
  }

  private total(d: { total: Cifras; zonas: (Cifras & { zona_id: string })[] }): Cifras {
    if (this.canton().id === PROVINCIA) return d.total;
    const suyas = this.delElegido(d.zonas);
    const activas = suyas.reduce((s, z) => s + z.activas, 0);
    const visitadas = suyas.reduce((s, z) => s + z.visitadas, 0);
    return { activas, visitadas, porcentaje: activas ? Math.round((visitadas / activas) * 1000) / 10 : null };
  }

  /** La cobertura de la semana elegida aquí, para la tarjeta de arriba del Resumen. */
  readonly resumenCobertura = computed(() => {
    const d = this.cobertura.valor();
    return {
      estado: this.estadoDe(this.cobertura),
      total: d && this.total(d),
      semana: this.cobertura.semana().numero,
      sinLecturas: this.cobertura.tituloVacio('lecturas'),
    };
  });

  readonly todoFalla = computed(() => [this.ranking, this.cobertura, this.participacion].every((c) => c.estado() === 'error'));

  reintentarTodo(): void {
    if (this.zonas() === 'error') void this.cargarZonas();
    for (const c of [this.ranking, this.cobertura, this.participacion]) void c.cargar();
  }

  reintentarCobertura(): void {
    this.reintentar(this.cobertura);
  }

  protected estadoDe(consulta: { estado: () => EstadoDatos }): EstadoDatos {
    const zonas = this.zonas();
    return this.canton().id !== PROVINCIA && typeof zonas === 'string' ? zonas : consulta.estado();
  }

  protected reintentar(consulta: { cargar: () => Promise<void> }): void {
    if (this.zonas() === 'error') void this.cargarZonas();
    void consulta.cargar();
  }

  /** La pantalla ya dice una vez que hay datos simulados: en la fila solo se nombra lo que no lo es. */
  private origen(origen: Origen): string {
    if (origen === 'CAMPO') return ', dato de campo';
    return origen === 'MIXTO' && this.simulado.visible() ? ', de campo y simuladas' : '';
  }

  private nota(con: string | undefined): string {
    return con === 'mongodb' ? 'Cifra recalculada desde el registro completo; puede tardar un poco más.' : '';
  }

  /**
   * Las zonas de respaldo (un cantón entero) no tienen ovitrampas hasta que alguien instala una:
   * nombrarlas como «sin lecturas» confundiría. Si la cobertura falla o la zona no está en el
   * catálogo no se sabe, y se nombra.
   */
  private conQueLeer<T extends { zona_id: string }>(zonas: T[]): T[] {
    const con = this.conOvitrampas();
    if (!con) return this.cobertura.estado() === 'cargando' ? [] : zonas;
    return zonas.filter((z) => con.has(z.zona_id) || !this.porId().has(z.zona_id));
  }

  protected readonly vistaRanking = computed(() => {
    const d = this.ranking.valor();
    const zonas = this.delElegido(d?.zonas ?? []);
    const barras: Barra[] = zonas.map((z) => ({
      nombre: this.nombre(z.zona_id, z.zona_nombre),
      valor: z.indice_positividad,
      texto: `${numero.format(z.indice_positividad)} %`,
      detalle: `${z.ovitrampas_leidas} ${z.ovitrampas_leidas === 1 ? 'ovitrampa leída' : 'ovitrampas leídas'}, ${z.ovitrampas_positivas} ${z.ovitrampas_positivas === 1 ? 'positiva' : 'positivas'}${this.origen(z.origen)}`,
    }));
    const primera = barras[0];
    return {
      barras,
      resumen: primera ? `${quitarSufijoSimulado(primera.nombre)}, ${primera.texto} de sus ovitrampas con huevos` : this.ranking.tituloVacio('lecturas'),
      sinLecturas: this.conQueLeer(this.delElegido<{ zona_id: string; zona_nombre: string | null }>(d?.sin_lecturas ?? [])).map((z) => this.nombre(z.zona_id, z.zona_nombre)).join(', '),
      nota: this.nota(d?.calculado_con),
      tabla: {
        columnas: ['Zona', 'IPO (%)', 'Leídas', 'Positivas'],
        filas: zonas.map((z, i) => [barras[i].nombre, z.indice_positividad, z.ovitrampas_leidas, z.ovitrampas_positivas]),
      },
    };
  });

  protected readonly vistaCobertura = computed(() => {
    const d = this.cobertura.valor();
    const zonas = this.delElegido<NonNullable<typeof d>['zonas'][number]>(d?.zonas ?? []).map((z) => ({ ...z, nombre: this.nombre(z.zona_id) }));
    const total = d && this.total(d);
    return {
      resumen: total?.visitadas ? `${total.visitadas} de ${total.activas} visitadas` : this.cobertura.tituloVacio('lecturas'),
      descripcion: total ? `${total.visitadas} de ${total.activas} ovitrampas visitadas (${numero.format(total.porcentaje ?? 0)} %).` : '',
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
    const resumen = d?.unicos ? `${d.unicos} ${d.unicos === 1 ? 'persona' : 'personas'} en la semana ${this.participacion.semana().numero}` : this.participacion.tituloVacio('reportes');
    return { resumen, nota: this.nota(d?.calculado_con) };
  });
}
