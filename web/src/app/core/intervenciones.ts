import { HttpClient } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Canton } from './canton';
import { delCanton } from './cantones';
import { Config } from './config';
import { Parroquias, zonasDe } from './parroquias';
import { quitarSufijoSimulado } from './simulado';

/** Acción de control SIMULADA: en la demostración, los huevos de su zona bajan unas semanas. */
export interface IntervencionSimulada {
  id: string;
  barrio_id: string;
  zona_id: string;
  barrio: string;
  canton: string;
  tipo: string;
  fecha: string;
}

const TIPOS: Record<string, string> = {
  ELIMINACION_CRIADEROS: 'Eliminación de criaderos',
  LARVICIDA: 'Aplicación de larvicida',
  VISITA_CASA_A_CASA: 'Visitas casa a casa',
};
const diaMes = new Intl.DateTimeFormat('es-EC', { day: 'numeric', month: 'long', timeZone: 'America/Guayaquil' });

/** «Aplicación de larvicida en Centro, 8 de diciembre». */
export const describir = (i: IntervencionSimulada) =>
  `${TIPOS[i.tipo] ?? 'Intervención'} en ${quitarSufijoSimulado(i.barrio)}, ${diaMes.format(new Date(i.fecha))}`;

/** Lo secundario de una pantalla se pide cuando lo principal ya salió. */
export const ESPERA_SECUNDARIA = 600;

@Injectable({ providedIn: 'root' })
export class Intervenciones {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  private readonly canton = inject(Canton).actual;
  private readonly parroquias = inject(Parroquias);
  private readonly todas = signal<IntervencionSimulada[]>([]);
  readonly fallo = signal(false);

  /** Las del cantón o la parroquia de la barra, de la más reciente a la más antigua. */
  readonly delLugar = computed(() => {
    const trampas = this.parroquias.trampas();
    const zonas = this.parroquias.elegida() && new Set(zonasDe(trampas ?? []));
    return this.todas()
      .filter((i) => delCanton(this.canton(), i.canton) && (!zonas || zonas.has(i.zona_id)))
      .sort((a, b) => b.fecha.localeCompare(a.fecha));
  });

  async cargar(): Promise<void> {
    try {
      const r = await firstValueFrom(this.http.get<{ datos: IntervencionSimulada[] }>(this.config.api('/api/geolab/intervenciones')));
      this.todas.set(Array.isArray(r.datos) ? r.datos : []);
      this.fallo.set(false);
    } catch {
      this.fallo.set(true);
    }
  }
}
