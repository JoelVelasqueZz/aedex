import sharp from 'sharp';
import { tipoImagen } from './tipo-imagen';

/** Unos 40 megapíxeles: una imagen mayor es casi seguro una bomba de descompresión. */
const MAXIMO_PIXELES = 40_000_000;
const LADO_MINIATURA = 320;

/**
 * Re-codifica a JPEG: sharp no copia EXIF (GPS incluido), XMP ni ICC, y `rotate()`
 * aplica antes la orientación que venía en esos metadatos. Lanza si no es una imagen
 * JPEG, PNG o WebP que se pueda leer.
 */
export async function limpiarFoto(bytes: Buffer): Promise<Buffer> {
  if (!tipoImagen(bytes)) throw new Error('No es una imagen JPEG, PNG o WebP');
  return sharp(bytes, { limitInputPixels: MAXIMO_PIXELES })
    .rotate()
    .flatten({ background: '#ffffff' })
    .jpeg({ quality: 80 })
    .toBuffer();
}

/** Se hace al momento y no se guarda: la foto completa sigue siendo la única copia. */
export function miniatura(bytes: Buffer): Promise<Buffer> {
  return sharp(bytes, { limitInputPixels: MAXIMO_PIXELES })
    .resize({ width: LADO_MINIATURA, height: LADO_MINIATURA, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: 70 })
    .toBuffer();
}
