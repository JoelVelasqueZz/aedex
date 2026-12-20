import sharp from 'sharp';
import { tipoImagen } from './tipo-imagen';

/** Unos 40 megapíxeles: una imagen mayor es casi seguro una bomba de descompresión. */
const MAXIMO_PIXELES = 40_000_000;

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
