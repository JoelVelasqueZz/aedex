export type TipoImagen = 'image/jpeg' | 'image/png' | 'image/webp';

const empiezaCon = (b: Buffer, firma: number[]) => firma.every((v, i) => b[i] === v);

/** Tipo real según los primeros bytes; el MIME que declara el cliente no basta. */
export function tipoImagen(b: Buffer): TipoImagen | null {
  if (empiezaCon(b, [0xff, 0xd8, 0xff])) return 'image/jpeg';
  if (empiezaCon(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png';
  if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}
