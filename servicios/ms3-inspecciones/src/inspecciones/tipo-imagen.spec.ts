import { tipoImagen } from './tipo-imagen';

const bytes = (...b: number[]) => Buffer.from(b);

describe('tipoImagen', () => {
  it('reconoce JPEG, PNG y WebP por sus primeros bytes', () => {
    expect(tipoImagen(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe('image/jpeg');
    expect(tipoImagen(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe('image/png');
    expect(tipoImagen(Buffer.from('RIFF\x10\x00\x00\x00WEBPVP8 ', 'latin1'))).toBe('image/webp');
  });

  it('rechaza lo demás, aunque se parezca', () => {
    expect(tipoImagen(Buffer.from('hola, no soy una foto'))).toBeNull();
    expect(tipoImagen(Buffer.from('RIFF\x10\x00\x00\x00WAVEfmt ', 'latin1'))).toBeNull();
    expect(tipoImagen(bytes(0x89, 0x50, 0x4e, 0x47))).toBeNull();
    expect(tipoImagen(Buffer.alloc(0))).toBeNull();
  });
});
