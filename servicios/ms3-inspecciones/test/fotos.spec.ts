import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { cargarFotos } from '../src/demo/fotos';

const TIPOS = ['llanta', 'tanque', 'recipiente', 'maceta', 'botella', 'canaleta'];

describe('fotos de demostración', () => {
  let carpeta: string;
  const guardar = async (nombre: string, ancho = 40) =>
    writeFileSync(join(carpeta, nombre), await sharp({ create: { width: ancho, height: 30, channels: 3, background: '#888' } }).jpeg().toBuffer());

  beforeEach(async () => {
    carpeta = mkdtempSync(join(tmpdir(), 'fotos-'));
    for (const t of TIPOS) for (const n of [1, 2, 3]) await guardar(`${t}-${n}.jpeg`, 40 + n);
    for (const n of [1, 2, 3, 4]) await guardar(`ovitrampa-${n}.jpeg`, 50 + n);
  });
  afterEach(() => rmSync(carpeta, { recursive: true, force: true }));

  it('con las 18 de reportes y las 4 de ovitrampas no falta nada, y cada número da la suya', async () => {
    const fotos = await cargarFotos(carpeta);
    expect([fotos.faltan, fotos.avisos]).toEqual([[], []]);
    expect((await sharp(fotos.de('inspeccion-ovitrampa', 2)).metadata()).width).toBe(53);
    expect((await sharp(fotos.de('reporte-maceta-o-florero', 0)).metadata()).width).toBe(41);
    expect((await sharp(fotos.de('reporte-botella-o-lata', 2)).metadata()).width).toBe(43);
  });

  it('dice cuáles faltan', async () => {
    rmSync(join(carpeta, 'ovitrampa-4.jpeg'));
    rmSync(join(carpeta, 'tanque-2.jpeg'));
    expect((await cargarFotos(carpeta)).faltan).toEqual(['ovitrampa: hay 3 de 4', 'tanque: hay 2 de 3']);
  });

  it('guarda una copia reducida de las grandes, sin tocar el original', async () => {
    await guardar('llanta-1.jpeg', 4000);
    const { width } = await sharp((await cargarFotos(carpeta)).de('reporte-llanta', 0)).metadata();
    expect(width).toBe(1600);
    expect((await sharp(join(carpeta, 'llanta-1.jpeg')).metadata()).width).toBe(4000);
  });
});
