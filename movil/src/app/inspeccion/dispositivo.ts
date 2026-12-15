import { Camera } from '@capacitor/camera';
import { Geolocation } from '@capacitor/geolocation';
import { Gps } from './formulario';

export const MAXIMO_FOTO = 5 * 1024 * 1024;

/** El servidor exige que el tipo declarado coincida con los primeros bytes. */
async function tipoReal(foto: Blob): Promise<string> {
  const b = new Uint8Array(await foto.slice(0, 12).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50) return 'image/png';
  if (b[8] === 0x57 && b[9] === 0x45) return 'image/webp';
  throw new Error('La foto debe ser JPEG, PNG o WebP');
}

export async function tomarFoto(): Promise<Blob> {
  const { webPath } = await Camera.takePhoto({ quality: 70, targetWidth: 1280, targetHeight: 1280, correctOrientation: true });
  const original = await (await fetch(webPath!)).blob();
  if (original.size > MAXIMO_FOTO) throw new Error('La foto pesa más de 5 MB; elija una más pequeña');
  return new Blob([original], { type: await tipoReal(original) });
}

export async function obtenerGps(): Promise<Gps> {
  const { coords } = await Geolocation.getCurrentPosition({ enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
  return { lat: coords.latitude, lng: coords.longitude, precision: Math.round(coords.accuracy) };
}
