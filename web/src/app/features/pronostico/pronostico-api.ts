import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { Config } from '../../core/config';
import { NivelCiudadano } from './vista/dos-medidas';
import { Situacion } from './vista/situacion-actual';
import { Errores, LluviaSemana, Nivel, Observado, Oni, Previsto, Semana, Tendencia } from './vista/tipos';

export interface Pronostico {
  provincia: string;
  nombre: string;
  disponible: boolean;
  motivo: string | null;
  datosHasta: Semana;
  aviso: string;
  cortesRiesgo: number[];
  observado: Observado[];
  estimaciones: Previsto[];
  pronostico: Previsto[];
  ultimaSemanaConfirmada?: Semana;
  nivelRiesgo: Nivel;
  tendencia: Tendencia | null;
  referenciaTendencia: { semanas: Semana[]; casosPromedio: number } | null;
  errorPorHorizonte?: Record<string, Errores>;
  /** El nivel que ve la ciudadanía en la app: mide otra cosa. */
  semaforo?: NivelCiudadano;
  fuentes: { clave: string; atribucion: string; enlace: string; licencia: string }[];
}

export interface ProvinciaRiesgo {
  provincia: string;
  nombre: string;
  disponible: boolean;
  motivo: string | null;
  nivelRiesgo: Nivel;
  tendencia: Tendencia | null;
  proximaSemana: Previsto | null;
}

export interface Modelo {
  receta: { rezago_oni: number | null; objetivo: string };
  metricas: { porHorizonte: Record<string, Errores>; coberturaIntervalo80?: number };
  aporteOni: Record<string, number> | null;
}

@Injectable({ providedIn: 'root' })
export class PronosticoApi {
  private readonly http = inject(HttpClient);
  private readonly config = inject(Config);

  private get<T>(ruta: string) {
    return firstValueFrom(this.http.get<T>(this.config.api(ruta)));
  }

  pronostico = (provincia: string) => this.get<Pronostico>(`/api/ml/pronostico?provincia=${encodeURIComponent(provincia)}&semanas=16`);
  riesgo = () => this.get<{ provincias: ProvinciaRiesgo[] }>('/api/ml/riesgo');
  modelo = () => this.get<Modelo>('/api/ml/modelo');
  situacion = () => this.get<Situacion>('/api/datos/situacion');
  enso = () => this.get<Oni[]>('/api/datos/enos');
  clima = (provincia: string, desde: string) =>
    this.get<{ clima: LluviaSemana[] }>(`/api/datos/series?provincia=${encodeURIComponent(provincia)}&desde=${desde}`);
}
