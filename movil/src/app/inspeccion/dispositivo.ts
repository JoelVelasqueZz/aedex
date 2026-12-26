import { Camera } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Geolocation } from '@capacitor/geolocation';
import { Gps } from './formulario';
import { calidadActual } from './calidad-foto';

export const MAXIMO_FOTO = 5 * 1024 * 1024;

/** El servidor exige que el tipo declarado coincida con los primeros bytes. */
async function tipoReal(foto: Blob): Promise<string> {
  const b = new Uint8Array(await foto.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  throw new Error('La foto debe ser JPEG, PNG o WebP');
}

export const MAXIMO_FOTOS = 4;


export function reducir(ancho: number, alto: number, maximo: number): { ancho: number; alto: number } {
  const factor = Math.min(1, maximo / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * factor), alto: Math.round(alto * factor) };
}

/** En el navegador la cámara ignora el tamaño pedido: se reduce aquí. Si no se puede, va la original. */
async function comprimir(original: Blob): Promise<Blob> {
  try {
    const imagen = await createImageBitmap(original, { imageOrientation: 'from-image' });
    const { ancho, alto } = reducir(imagen.width, imagen.height, calidadActual().lado);
    const lienzo = document.createElement('canvas');
    lienzo.width = ancho;
    lienzo.height = alto;
    lienzo.getContext('2d')!.drawImage(imagen, 0, 0, ancho, alto);
    const menor = await new Promise<Blob | null>((r) => lienzo.toBlob(r, 'image/jpeg', calidadActual().calidad));
    return menor && menor.size < original.size ? menor : original;
  } catch {
    return original;
  }
}

export async function tomarFoto(): Promise<Blob> {
  const { webPath } = await Camera.takePhoto({ quality: Math.round(calidadActual().calidad * 100), targetWidth: calidadActual().lado, targetHeight: calidadActual().lado, correctOrientation: true,
    // En el navegador, la cámara o la galería del sistema: la de dentro de la página sale en inglés y va peor
    ...(!Capacitor.isNativePlatform() && { webUseInput: true }),
  });
  const foto = await comprimir(await (await fetch(webPath!)).blob());
  if (foto.size > MAXIMO_FOTO) throw new Error('La foto pesa más de 5 MB; elija una más pequeña');
  return new Blob([foto], { type: await tipoReal(foto) });
}

export async function obtenerGps(): Promise<Gps> {
  const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  return { lat: coords.latitude, lng: coords.longitude, precision: Math.round(coords.accuracy) };
}
