import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { Config } from '../../core/config';
import type { NivelParte } from '../../core/partes';
import type { CantonGeo } from '../../relieve/datos-relieve';

/** Solo niveles: el servidor no manda cifras (docs/ARQUITECTURA.md, sección 6). */
export interface MapaPublico {
  origen: 'SIMULADO';
  /** Primer y último día, «AAAA-MM-DD». */
  desde: string;
  hasta: string;
  /** Ovitrampas leídas que hacen falta para mostrar una parroquia. */
  minimo: number;
  cantones: { canton: string; nivel: NivelParte }[];
  parroquias: { codigo: string; nombre: string; canton: string; nivel: NivelParte }[];
}

export interface Contornos {
  fuente: string | null;
  licencia: string | null;
  parroquias: (CantonGeo & { canton: string })[];
}

export interface TendenciaPublica {
  origen: 'REAL';
  semanas: { semana: string; inicio: string; casos: number; preliminar: boolean }[];
  comparacion: { semanas: string[]; casos: number; casosPeriodoAnterior: number; porcentaje: number } | null;
  fechaCorte: string | null;
  fuentes: string[];
}

/** Con el dato viejo llega «SIN_DATOS» y sin fecha. */
export interface NivelPublico {
  nivel: string;
  /** Domingo en que empieza la semana del dato. */
  fechaInicio: string | null;
}

/** Lo que se ve sin sesión. */
@Injectable({ providedIn: 'root' })
export class PublicoApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);
  private pedir = <T>(que: string) => firstValueFrom(this.http.get<T>(this.config.api(`/api/publico/${que}`)).pipe(timeout(15_000)));

  readonly mapa = () => this.pedir<MapaPublico>('mapa');
  readonly contornos = () => this.pedir<Contornos>('contornos');
  readonly tendencia = () => this.pedir<TendenciaPublica>('tendencia');
  readonly semaforo = () => this.pedir<NivelPublico>('semaforo');
}
