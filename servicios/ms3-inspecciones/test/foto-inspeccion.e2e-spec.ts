import { INestApplication } from '@nestjs/common';
import { GridFSBucket, ObjectId } from 'mongodb';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { publicarTag } from './eventos-tags';
import { FIRMA_BUENA, tagFalso } from './tag-falso';

jest.setTimeout(240_000);

describe('foto de una inspección (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  let conGps: Buffer;
  const trampa = randomUUID();

  beforeAll(async () => {
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url, OUTBOX_MS: '600000' });
    await publicarTag(entorno.redis, trampa);
    await eventualmente(async () => expect(await entorno.db.collection('trampas').countDocuments()).toBe(1));
    // Foto «tomada» en Quito, a cientos de kilómetros de la trampa
    conGps = await sharp({ create: { width: 64, height: 48, channels: 3, background: '#0a7' } })
      .withExif({
        IFD0: { Make: 'Camara de prueba' },
        IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '0/1 13/1 0/1', GPSLongitudeRef: 'W', GPSLongitude: '78/1 30/1 0/1' },
      })
      .jpeg()
      .toBuffer();
  });
  afterAll(async () => {
    await entorno?.cerrar();
    await tag?.cerrar();
  });

  const enviar = (bytes: Buffer, tipo: string) => {
    const datos = {
      id: randomUUID(),
      objeto_id: trampa,
      firma: FIRMA_BUENA,
      canal: 'QR',
      timestamp: new Date().toISOString(),
      gps: { lat: -3.2581, lng: -79.9554, precision: 8 },
      formulario: { estado: 'CON_AGUA', huevos: 3 },
    };
    return request(app.getHttpServer())
      .post('/api/inspecciones')
      .set('Authorization', bearer('TECNICO'))
      .field('datos', JSON.stringify(datos))
      .attach('foto', bytes, { filename: 'foto', contentType: tipo });
  };
  const guardada = async (id: string): Promise<Buffer> => {
    const partes: Buffer[] = [];
    const bucket = new GridFSBucket(entorno.db, { bucketName: 'fs' });
    for await (const parte of bucket.openDownloadStream(new ObjectId(id))) partes.push(parte as Buffer);
    return Buffer.concat(partes);
  };

  it('se guarda como JPEG sin EXIF; la geocerca usa el GPS del cuerpo, no el de la foto', async () => {
    expect((await sharp(conGps).metadata()).exif).toBeDefined();

    const res = await enviar(conGps, 'image/jpeg').expect(201);
    const meta = await sharp(await guardada(res.body.fotos[0])).metadata();

    expect(meta.format).toBe('jpeg');
    expect(meta.exif).toBeUndefined();
    expect([meta.width, meta.height]).toEqual([64, 48]);
    expect(await entorno.db.collection('fs.files').findOne({ _id: new ObjectId(res.body.fotos[0]) }))
      .toMatchObject({ metadata: { contentType: 'image/jpeg' } });
  });

  it('un PNG también se guarda como JPEG', async () => {
    const png = await sharp({ create: { width: 10, height: 10, channels: 4, background: '#fff' } }).png().toBuffer();
    const res = await enviar(png, 'image/png').expect(201);
    expect((await sharp(await guardada(res.body.fotos[0])).metadata()).format).toBe('jpeg');
  });

  it('una imagen dañada con cabecera válida responde 400 y no guarda nada', async () => {
    const antes = await entorno.db.collection('fs.files').countDocuments();
    await enviar(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]), 'image/jpeg').expect(400);
    expect(await entorno.db.collection('fs.files').countDocuments()).toBe(antes);
  });
});
