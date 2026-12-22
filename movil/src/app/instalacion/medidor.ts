import { Injectable } from '@angular/core';
import { Geolocation, PositionOptions, WatchPositionCallback } from '@capacitor/geolocation';
import { mensajeError } from '../core/mensajes';
import { Gps } from '../inspeccion/formulario';

/** Aquí la precisión siempre se conoce: sin ella no se puede instalar. */
export type GpsMedido = Required<Gps>;

export const MINIMO_MS = 10_000;
export const MAXIMO_MS = 30_000;

/** Sin `interval`, Android solo entregaría una lectura cada `timeout`. */
const OPCIONES: PositionOptions = { enableHighAccuracy: true, timeout: MAXIMO_MS, maximumAge: 0, interval: 1000, minimumUpdateInterval: 500 };

/** Hacia arriba y con un decimal: 15,04 m no puede pasar por 15. */
const redondear = (m: number): number => Math.ceil(Number((m * 10).toFixed(6))) / 10;

/** Permiso de ubicación negado, en el navegador (código 1) o en Android. */
export function ubicacionNegada(e: unknown): boolean {
  const { code, message } = (e ?? {}) as { code?: unknown; message?: unknown };
  return code === 1 || code === 'OS-PLUG-GLOC-0003' || (typeof message === 'string' && /permission.*denied/i.test(message));
}

/** Servicio de ubicación apagado, o la persona no quiso encenderlo. */
const APAGADA = ['OS-PLUG-GLOC-0007', 'OS-PLUG-GLOC-0009', 'OS-PLUG-GLOC-0017'];

/** El plugin de Android da sus motivos en inglés. */
export function motivoGps(e: unknown): string {
  const { code } = (e ?? {}) as { code?: unknown };
  return APAGADA.includes(code as string) ? 'la ubicación del teléfono está apagada; enciéndela y vuelve a medir' : mensajeError(e);
}

/** Varias lecturas seguidas del GPS: la primera suele ser la peor. */
@Injectable({ providedIn: 'root' })
export class MedidorGps {
  /** Se pueden cambiar en las pruebas (el plugin es un proxy). */
  vigilar = (alLeer: WatchPositionCallback): Promise<string> => Geolocation.watchPosition(OPCIONES, alLeer);
  soltar = (id: string): Promise<void> => Geolocation.clearWatch({ id });

  /**
   * Devuelve la mejor lectura: a los 10 s si ya llega al límite, en cuanto llegue después, o a los
   * 30 s tal como esté. null si se canceló. Falla sin permiso o si no hubo ninguna lectura.
   */
  medir({ limite, señal, alMejorar }: { limite: number; señal: AbortSignal; alMejorar: (g: GpsMedido) => void }): Promise<GpsMedido | null> {
    return new Promise((resolver, rechazar) => {
      let mejor: GpsMedido | null = null;
      let ultimoError: unknown;
      let minimoCumplido = false;
      let fin = false;
      let vigia: string | undefined;

      const cerrar = (acabar: () => void) => {
        if (fin) return;
        fin = true;
        clearTimeout(minimo);
        clearTimeout(maximo);
        señal.removeEventListener('abort', cancelar);
        if (vigia !== undefined) void this.soltar(vigia).catch(() => undefined);
        acabar();
      };
      const cancelar = () => cerrar(() => resolver(null));
      const revisar = () => {
        if (minimoCumplido && mejor && mejor.precision <= limite) cerrar(() => resolver(mejor));
      };
      const fallar = (e: unknown) => {
        ultimoError = e;
        if (ubicacionNegada(e)) cerrar(() => rechazar(e));
      };

      const minimo = setTimeout(() => {
        minimoCumplido = true;
        revisar();
      }, MINIMO_MS);
      const maximo = setTimeout(
        () => cerrar(() => (mejor ? resolver(mejor) : rechazar(ultimoError ?? new Error('El GPS no dio ninguna lectura; prueba de nuevo a cielo abierto')))),
        MAXIMO_MS,
      );
      señal.addEventListener('abort', cancelar);
      if (señal.aborted) return cancelar();

      this.vigilar((posicion, error) => {
        if (fin) return;
        if (error || !posicion) return fallar(error);
        const { latitude: lat, longitude: lng, accuracy } = posicion.coords;
        // Android informa 0 cuando no conoce la precisión
        if (!(accuracy > 0)) return;
        const precision = redondear(accuracy);
        if (mejor && precision >= mejor.precision) return;
        mejor = { lat, lng, precision };
        alMejorar(mejor);
        revisar();
      }).then(
        (id) => {
          vigia = id;
          if (fin) void this.soltar(id).catch(() => undefined);
        },
        (e) => cerrar(() => rechazar(e)),
      );
    });
  }
}
