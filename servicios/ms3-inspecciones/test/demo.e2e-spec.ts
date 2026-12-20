import { INestApplication } from '@nestjs/common';
import { GridFSBucket, ObjectId } from 'mongodb';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import request from 'supertest';
import { cargarConfig } from '../src/config';
import { borrarDemo, estadoDemo, sembrarDemo } from '../src/demo/sembrar';
import { RespuestaPronostico, semanasDemo } from '../src/demo/pronostico';
import { sembrarGeolab } from '../src/geolab/semilla';
import { VerificadorEtiquetas } from '../src/inspecciones/verificador';
import { BaseDatos } from '../src/mongo/base-datos';
import { crearRedis } from '../src/redis';
import { TrampasService } from '../src/trampas/trampas';
import { Entorno, bearer, crearEntorno, eventualmente } from './entorno';
import { manifiestoDePrueba } from './manifiesto-demo';
import { tagFalso } from './tag-falso';

jest.setTimeout(240_000);

const AHORA = new Date();
const pronostico: RespuestaPronostico = {
  estimaciones: [],
  pronostico: semanasDemo(AHORA).map((s) => {
    const [anio, semana] = s.id.split('-').map(Number);
    return { anio, semana, nivelRiesgo: 'ALTO', casos: 60 };
  }),
};
const manifiesto = manifiestoDePrueba();

describe('siembra de demostración (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  let bd: BaseDatos;
  let fotos: string;
  let redis: ReturnType<typeof crearRedis>;
  const previa = randomUUID();
  const reportePrevio = randomUUID();

  const deps = () => {
    const config = { ...cargarConfig(), tagServiceUrl: tag.url };
    return { bd, redis, config, trampas: new TrampasService(bd), verificador: new VerificadorEtiquetas(config) };
  };
  const sembrar = (extra: Partial<Parameters<typeof sembrarDemo>[1]> = {}) =>
    sembrarDemo(deps(), {
      manifiesto,
      autorizacion: bearer('TECNICO', '4'),
      tecnico: 4,
      ahora: AHORA,
      carpetaFotos: fotos,
      pronostico: async () => pronostico,
      ...extra,
    });
  const col = (nombre: string) => entorno.db.collection<any>(nombre);
  const conteos = async () => ({
    trampas: await col('trampas').countDocuments(),
    inspecciones: await col('inspecciones').countDocuments(),
    reportes: await col('reportes_ciudadanos').countDocuments(),
    fotos: await col('fs.files').countDocuments(),
    fotosReportes: await col('fotos_reportes.files').countDocuments(),
    focos: await entorno.geolab.collection('focos').countDocuments(),
    barrios: await entorno.geolab.collection('barrios').countDocuments(),
  });
  const eventos = async () =>
    (await entorno.redis.xrange('eventos:inspecciones', '-', '+')).map(([, c]) => {
      const o: Record<string, string> = {};
      for (let i = 0; i < c.length; i += 2) o[c[i]] = c[i + 1];
      return o;
    });

  beforeAll(async () => {
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url });
    bd = await BaseDatos.conectar(cargarConfig());
    redis = crearRedis(cargarConfig(), 'demo-prueba');
    fotos = mkdtempSync(join(tmpdir(), 'fotos-demo-'));
    const imagen = () => sharp({ create: { width: 32, height: 24, channels: 3, background: '#888' } });
    for (const nombre of ['marcador-inspeccion-ovitrampa.jpg', 'marcador-inspeccion-criadero.jpg', 'marcador-reporte.jpg']) {
      writeFileSync(join(fotos, nombre), await imagen().jpeg().toBuffer());
    }
    // Una foto «del usuario», con GPS en sus metadatos
    writeFileSync(
      join(fotos, 'reporte-llanta-01.jpg'),
      await imagen().withExif({ IFD3: { GPSLatitudeRef: 'S', GPSLatitude: '3/1 15/1 0/1' } }).jpeg().toBuffer(),
    );
    writeFileSync(join(fotos, 'inspeccion-ovitrampa-01.jpg'), Buffer.from('esto no es una foto'));

    // Datos anteriores que el borrado selectivo no debe alcanzar
    await sembrarGeolab(entorno.geolab);
    await col('inspecciones').insertOne({
      _id: previa, objeto_id: randomUUID(), tipo: 'OVITRAMPA', zona_id: 'z-demo', tecnico_id: 4, canal: 'QR',
      timestamp: new Date(), gps: { type: 'Point', coordinates: [-79.9554, -3.2581] },
      validacion: { firma_ok: true, manual: false, en_geocerca: true }, formulario: { estado: 'CON_AGUA', huevos: 3 },
      fotos: [], sincronizado: true, capturada_offline: false, recibido_en: new Date(),
    });
    await col('reportes_ciudadanos').insertOne({
      _id: reportePrevio, usuario_id: '6', tipo_criadero: 'LLANTA', simulado: true, creado_en: new Date(),
      ubicacion: { type: 'Point', coordinates: [-79.955, -3.258] },
    });
  });
  afterAll(async () => {
    redis?.disconnect();
    await bd?.onApplicationShutdown();
    await entorno?.cerrar();
    await tag?.cerrar();
    if (fotos) rmSync(fotos, { recursive: true, force: true });
  });

  it('sin pronóstico no siembra ni borra nada', async () => {
    const antes = await conteos();
    await expect(sembrar({ pronostico: async () => Promise.reject(new Error('ml-service caído')) })).rejects.toThrow('caído');
    expect(await conteos()).toEqual(antes);
  });

  it('con una firma que tag-service no acepta no siembra nada', async () => {
    const antes = await col('inspecciones').countDocuments();
    const mala = { ...manifiesto, trampas: manifiesto.trampas.map((t, i) => (i ? t : { ...t, firma: 'otra' })) };
    await expect(sembrar({ manifiesto: mala })).rejects.toThrow('firma');
    expect(await col('inspecciones').countDocuments()).toBe(antes);
  });

  it('siembra con marca y lote, avisa de las fotos inservibles y publica los eventos', async () => {
    const r = await sembrar();

    expect(r.inspecciones).toBeGreaterThan(250);
    expect(r.reportes).toBeGreaterThan(30);
    expect(r.avisos.join()).toContain('inspeccion-ovitrampa-01.jpg');
    expect(await col('inspecciones').countDocuments({ lote: 'datos-demo', simulado: true })).toBe(r.inspecciones);
    expect(await col('trampas').countDocuments({ lote: 'datos-demo', simulado: true })).toBe(manifiesto.trampas.length);
    expect(await col('reportes_ciudadanos').countDocuments({ lote: 'datos-demo', simulado: true })).toBe(r.reportes);
    expect(await col('fs.files').countDocuments({ 'metadata.lote': { $ne: 'datos-demo' } })).toBe(0);

    await eventualmente(async () => expect(await col('inspecciones').countDocuments({ sincronizado: false })).toBe(0));
    const publicados = await eventos();
    expect(publicados[0]).toMatchObject({ evento: 'demo.borrado', lote: 'datos-demo' });
    expect(publicados.filter((e) => e.evento === 'inspection.created' && e.lote === 'datos-demo')).toHaveLength(r.inspecciones);
  });

  it('cada lectura está dentro de la geocerca y nunca en el futuro', async () => {
    const todas = await col('inspecciones').find({ lote: 'datos-demo' }).toArray();
    expect(todas.every((i) => i.validacion.en_geocerca && i.validacion.distancia_m <= 30 && i.validacion.firma_ok)).toBe(true);
    expect(todas.every((i) => i.timestamp <= new Date())).toBe(true);
  });

  it('las fotos se guardan sin EXIF', async () => {
    for (const bucketName of ['fs', 'fotos_reportes']) {
      const bucket = new GridFSBucket(entorno.db, { bucketName });
      const archivos = await col(`${bucketName}.files`).find().toArray();
      expect(archivos.length).toBeGreaterThan(0);
      for (const { _id } of archivos) {
        const partes: Buffer[] = [];
        for await (const p of bucket.openDownloadStream(_id as ObjectId)) partes.push(p as Buffer);
        expect((await sharp(Buffer.concat(partes)).metadata()).exif).toBeUndefined();
      }
    }
  });

  it('repetirlo no duplica nada', async () => {
    await sembrar();
    const primera = await conteos();
    await sembrar();
    expect(await conteos()).toEqual(primera);
    expect((await estadoDemo(bd)).ajenas).toBe(0);
  });

  it('el mapa y la cobertura cuentan los datos sembrados', async () => {
    const get = (ruta: string) => request(app.getHttpServer()).get(ruta).set('Authorization', bearer('SUPERVISOR'));
    const geo = await get('/api/geolab/geojson?capas=barrios,focos').expect(200);
    expect(geo.body.features.filter((f: any) => f.properties.capa === 'barrios')).toHaveLength(18);
    expect(geo.body.features.every((f: any) => f.properties.canton)).toBe(true);
    const densidad = await get('/api/geolab/barrios/densidad').expect(200);
    expect(densidad.body.datos.every((b: any) => b.canton)).toBe(true);
    const todo = await get('/api/geolab/intervencion').expect(200);
    const pinas = await get('/api/geolab/intervencion?canton=Pi%C3%B1as').expect(200);
    expect(pinas.body.datos.focos.length).toBeLessThan(todo.body.datos.focos.length);
    const cobertura = await get('/api/trampas/cobertura').expect(200);
    expect(cobertura.body.total.activas).toBe(manifiesto.trampas.length);
    expect(cobertura.body.total.visitadas).toBeGreaterThan(0);
  });

  it('el borrado quita solo el lote y devuelve la geobase de Machala', async () => {
    const r = await borrarDemo(deps());

    expect(r.inspecciones).toBeGreaterThan(250);
    expect(await conteos()).toEqual({
      trampas: 0, inspecciones: 1, reportes: 1, fotos: 0, fotosReportes: 0, focos: 12, barrios: 5,
    });
    expect((await col('inspecciones').findOne({ _id: previa as any }))).not.toBeNull();
    expect((await col('reportes_ciudadanos').findOne({ _id: reportePrevio as any }))).not.toBeNull();
    expect(await col('auditoria').countDocuments({ lote: 'datos-demo' })).toBe(0);
    expect((await eventos()).at(-1)).toMatchObject({ evento: 'demo.borrado' });
  });
});
