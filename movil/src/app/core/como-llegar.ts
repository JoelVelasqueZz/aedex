import { Injectable, inject } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { AlertController } from '@ionic/angular';
import { Posicion } from './geo';
import { Red } from './red';

/** Una coordenada sin ceros de más: -3.258 y no -3.258000. */
const num = (n: number): string => String(Number(n.toFixed(6)));

/** Hay un destino al que ir: dos números finitos y dentro de rango. */
export function posicionValida(p: Partial<Posicion> | null | undefined): p is Posicion {
  return (
    !!p &&
    typeof p.lat === 'number' &&
    typeof p.lng === 'number' &&
    Number.isFinite(p.lat) &&
    Number.isFinite(p.lng) &&
    Math.abs(p.lat) <= 90 &&
    Math.abs(p.lng) <= 180
  );
}

/** Ruta hacia el punto en Google Maps: abre la app en modo ruta o, si no está, el navegador. Solo lleva el destino. */
export const urlRuta = (p: Posicion): string => `https://www.google.com/maps/dir/?api=1&destination=${num(p.lat)},${num(p.lng)}`;

/** El punto para cualquier app de mapas: Android deja elegir cuál. Solo lleva el destino. */
export const urlGeo = (p: Posicion): string => `geo:${num(p.lat)},${num(p.lng)}?q=${num(p.lat)},${num(p.lng)}`;

/** Coordenadas en texto: 3 decimales para un punto de unos 100 m, 5 para el de una ovitrampa. */
export const textoCoordenadas = (p: Posicion, decimales: number): string => `${p.lat.toFixed(decimales)}, ${p.lng.toFixed(decimales)}`;

export interface AvisoPrevio {
  cabecera: string;
  mensaje: string;
  /** Texto del botón que sigue adelante; el otro siempre es «Cancelar». */
  continuar: string;
}

const TEXTO_APROXIMADA = 'Esta ubicación es aproximada, confírmala antes de ir.';
const TEXTO_SIN_CONEXION = 'Estás sin conexión. Tu app de mapas solo podrá guiarte si tiene el mapa de la zona descargado.';

/** Lo que hay que decir antes de abrir el mapa, en un solo aviso; null si no hace falta decir nada. */
export function avisoAntesDeAbrir({ aproximada, conectado }: { aproximada: boolean; conectado: boolean }): AvisoPrevio | null {
  if (aproximada && !conectado) {
    return { cabecera: 'Antes de ir', mensaje: `${TEXTO_APROXIMADA} ${TEXTO_SIN_CONEXION}`, continuar: 'Continuar' };
  }
  if (aproximada) return { cabecera: 'Ubicación aproximada', mensaje: TEXTO_APROXIMADA, continuar: 'Continuar' };
  if (!conectado) return { cabecera: 'Sin conexión', mensaje: TEXTO_SIN_CONEXION, continuar: 'Abrir igual' };
  return null;
}

export type ResultadoAbrir = 'abierto' | 'cancelado' | 'fallo';

/**
 * «Cómo llegar»: abre la navegación del teléfono hacia unas coordenadas, con la app de mapas que haya.
 * No usa claves ni servicios de pago, y al otro lado solo llegan las coordenadas.
 */
@Injectable({ providedIn: 'root' })
export class ComoLlegar {
  private readonly alertas = inject(AlertController);
  private readonly red = inject(Red);
  /** Se pueden cambiar en las pruebas. */
  nativo = Capacitor.isNativePlatform();
  /**
   * En el teléfono, Capacitor entrega cualquier enlace de fuera de la app a Android (`ACTION_VIEW`), que
   * abre la app de mapas o el navegador; si no hay quien lo abra, no avisa. En el navegador, otra pestaña.
   */
  abrirUrl: (url: string) => void = (url) => {
    if (this.nativo) window.location.href = url;
    else window.open(url, '_blank', 'noopener');
  };

  /** `https`: ruta en Google Maps. `geo`: que Android deje elegir la app de mapas. */
  async abrir(destino: Posicion, { aproximada, esquema = 'https' }: { aproximada: boolean; esquema?: 'https' | 'geo' }): Promise<ResultadoAbrir> {
    const aviso = avisoAntesDeAbrir({ aproximada, conectado: this.red.conectado() });
    if (aviso && !(await this.confirmar(aviso))) return 'cancelado';
    try {
      this.abrirUrl(esquema === 'geo' ? urlGeo(destino) : urlRuta(destino));
      return 'abierto';
    } catch {
      return 'fallo';
    }
  }

  private async confirmar({ cabecera, mensaje, continuar }: AvisoPrevio): Promise<boolean> {
    const alerta = await this.alertas.create({
      header: cabecera,
      message: mensaje,
      buttons: [{ text: 'Cancelar', role: 'cancel' }, { text: continuar, role: 'confirm' }],
    });
    await alerta.present();
    return (await alerta.onDidDismiss()).role === 'confirm';
  }
}
