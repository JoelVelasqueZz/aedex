import { Injectable, InjectionToken } from '@angular/core';
import { BarcodeFormat, BarcodeScanner } from '@capacitor-mlkit/barcode-scanning';
import { Capacitor } from '@capacitor/core';
import { MENSAJE_FORMATO_ANTERIOR, esFormatoAnterior, parsearUrlEtiqueta } from './url';

export interface Lectura {
  objetoId: string;
  firma: string;
  canal: 'QR' | 'NFC';
}

export interface OpcionesLectura {
  /** Dónde mostrar la cámara en el navegador (en Android hay pantalla propia). */
  video?: HTMLVideoElement;
  señal: AbortSignal;
}

/**
 * Una forma de leer la etiqueta. Para conectar NFC basta implementar
 * `disponible` y `leer` en CanalNfc (la URL grabada es la misma que la del QR).
 * El canal manual no lee etiquetas: es elegir la trampa en la ruta del día.
 */
export interface CanalLectura {
  readonly canal: 'QR' | 'NFC';
  readonly titulo: string;
  disponible(): Promise<boolean>;
  /** null si el usuario cancela. */
  leer(opciones: OpcionesLectura): Promise<Lectura | null>;
}

export const CANALES_LECTURA = new InjectionToken<CanalLectura[]>('CANALES_LECTURA');

export async function canalesDisponibles(canales: CanalLectura[]): Promise<CanalLectura[]> {
  const estados = await Promise.all(canales.map((c) => c.disponible().catch(() => false)));
  return canales.filter((_, i) => estados[i]);
}

export function lecturaQr(texto: string): Lectura {
  if (esFormatoAnterior(texto)) throw new Error(MENSAJE_FORMATO_ANTERIOR);
  const etiqueta = parsearUrlEtiqueta(texto);
  if (!etiqueta) throw new Error('Ese código QR no es una etiqueta de AEDEX');
  return { ...etiqueta, canal: 'QR' };
}

/** El lector de Google se cerró sin leer nada: la persona salió y no hay nada que avisar. */
export const saleSinLeer = (e: unknown): boolean => /cancel|failed to scan code/i.test((e as Error).message);

@Injectable()
export class CanalQr implements CanalLectura {
  readonly canal = 'QR';
  readonly titulo = 'Escanear código QR';

  async disponible(): Promise<boolean> {
    if (Capacitor.isNativePlatform()) return (await BarcodeScanner.isSupported()).supported;
    return !!navigator.mediaDevices?.getUserMedia;
  }

  leer(opciones: OpcionesLectura): Promise<Lectura | null> {
    return Capacitor.isNativePlatform() ? this.leerNativo() : this.leerNavegador(opciones);
  }

  private async leerNativo(): Promise<Lectura | null> {
    const { available } = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
    if (!available) {
      await BarcodeScanner.installGoogleBarcodeScannerModule();
      throw new Error('Se está instalando el lector de Google. Vuelva a intentarlo en unos segundos.');
    }
    try {
      const { barcodes } = await BarcodeScanner.scan({ formats: [BarcodeFormat.QrCode] });
      return barcodes.length ? lecturaQr(barcodes[0].rawValue ?? '') : null;
    } catch (e) {
      if (saleSinLeer(e)) return null;
      throw e;
    }
  }

  private async leerNavegador({ video, señal }: OpcionesLectura): Promise<Lectura | null> {
    const { BrowserQRCodeReader } = await import('@zxing/browser');
    if (señal.aborted) return null;
    let controles: { stop(): void } | undefined;
    let fin = false;
    let terminar!: (texto: string | null) => void;
    const texto = new Promise<string | null>((resolver) => (terminar = resolver));
    const cancelar = () => terminar(null);
    señal.addEventListener('abort', cancelar);
    try {
      controles = await new BrowserQRCodeReader().decodeFromConstraints(
        { video: { facingMode: 'environment' } },
        video,
        (resultado) => {
          if (resultado && !fin) terminar(resultado.getText());
        },
      );
      const leido = await texto;
      return leido === null ? null : lecturaQr(leido);
    } finally {
      fin = true;
      controles?.stop();
      señal.removeEventListener('abort', cancelar);
    }
  }
}

/** Pendiente de conectar un plugin NFC gratuito (fase de NFC real). */
@Injectable()
export class CanalNfc implements CanalLectura {
  readonly canal = 'NFC';
  readonly titulo = 'Acercar etiqueta NFC';

  async disponible(): Promise<boolean> {
    return false;
  }

  async leer(): Promise<Lectura | null> {
    throw new Error('La lectura NFC todavía no está disponible');
  }
}
