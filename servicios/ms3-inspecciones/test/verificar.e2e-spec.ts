import { INestApplication } from '@nestjs/common';
import { GridFSBucket } from 'mongodb';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import request from 'supertest';
import { cargarConfig } from '../src/config';
import { Entradas } from '../src/demo/entradas';
import { Manifiesto } from '../src/demo/generador';
import { semanasDemo } from '../src/demo/pronostico';
import { sembrarDemo } from '../src/demo/sembrar';
import { OtrosServicios, esperarEventos, previaDemo, verificarDemo } from '../src/demo/verificar';
import { VerificadorEtiquetas } from '../src/inspecciones/verificador';
import { BaseDatos } from '../src/mongo/base-datos';
import { crearRedis } from '../src/redis';
import { semanaDe } from '../src/semana';
import { TrampasService } from '../src/trampas/trampas';
import { Entorno, bearer, crearEntorno } from './entorno';
import { FIRMA_BUENA, tagFalso } from './tag-falso';
import { ZONAS } from './zonas-reales';

jest.setTimeout(240_000);

const AHORA = new Date();
const manifiesto: Manifiesto = {
  lote: 'datos-demo',
  zonas: ZONAS.map(([id, canton, nombre, anillo]) => ({ id, canton, nombre, geom: { type: 'Polygon', coordinates: [anillo] } })),
  trampas: ZONAS.flatMap(([id, , , , puntos], i) => puntos.map(([lng, lat], j) => ({
    objeto_id: `00000000-0000-4000-a${String(i).padStart(3, '0')}-${String(j).padStart(12, '0')}`,
    nombre: `${id}-${j + 1}`, firma: FIRMA_BUENA, zona_id: id, lng, lat, actualizado_en: '2026-10-01T10:00:00.000Z',
  }))),
};
const entradas: Entradas = {
  fecha_fin: '', avisos: [], semanas: semanasDemo(AHORA).map((s) => ({ id: s.id, nivel: 'ALTO', casos: 60, lluvia_mm: 80 })),
};

describe('verificar y previa (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  let bd: BaseDatos;
  let redis: ReturnType<typeof crearRedis>;
  const fotos = mkdtempSync(join(tmpdir(), 'fotos-verificar-'));

  /** Lo que responderían notification-service y epi-service si todo va bien. */
  const otros = (): OtrosServicios => ({
    alertas: async () => (await bd.db.collection<any>('inspecciones').find({ 'formulario.huevos': { $gt: 0 } }).toArray())
      .map((i) => ({ regla: 'OVITRAMPA_POSITIVA', inspeccion_id: i._id, huevos: i.formulario.huevos })),
    indicadores: async () => {
      const filas = new Map<string, any>();
      for (const i of await bd.db.collection<any>('inspecciones').find().toArray()) {
        const semana = semanaDe(i.timestamp).id;
        const f = filas.get(`${i.zona_id} ${semana}`) ?? { zona_id: i.zona_id, semana, leidas: new Set(), positivas: new Set(), huevos: 0 };
        filas.set(`${i.zona_id} ${semana}`, f);
        f.leidas.add(i.objeto_id);
        if (i.formulario.huevos) f.positivas.add(i.objeto_id);
        f.huevos += i.formulario.huevos;
      }
      return [...filas.values()].map((f) => ({ ...f, ovitrampas_leidas: f.leidas.size, ovitrampas_positivas: f.positivas.size }));
    },
  });
  const malos = (r: Awaited<ReturnType<typeof verificarDemo>>) => r.controles.filter((c) => !c.ok).map((c) => c.nombre);

  beforeAll(async () => {
    const marcador = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#888' } }).jpeg().toBuffer();
    for (const n of ['inspeccion-ovitrampa', 'inspeccion-criadero', 'reporte']) writeFileSync(join(fotos, `marcador-${n}.jpg`), marcador);
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url });
    const config = { ...cargarConfig(), tagServiceUrl: tag.url };
    bd = await BaseDatos.conectar(config);
    redis = crearRedis(config, 'verificar-prueba');
    await sembrarDemo({ bd, redis, config, trampas: new TrampasService(bd), verificador: new VerificadorEtiquetas(config) }, {
      manifiesto, autorizacion: bearer('TECNICO', '4'), tecnico: 4, ahora: AHORA, carpetaFotos: fotos,
      pronostico: async () => { throw new Error('con entradas no se pide'); }, entradas,
    });
  });
  afterAll(async () => {
    redis?.disconnect();
    await bd?.onApplicationShutdown();
    await entorno?.cerrar();
    await tag?.cerrar();
    rmSync(fotos, { recursive: true, force: true });
  });

  it('recién sembrado, todo coincide', async () => {
    const r = await verificarDemo(bd, otros());
    expect(malos(r)).toEqual([]);
    expect(r).toMatchObject({ ok: true, aparte: { inspecciones: 0, alertas: 0, ovitrampas: 0 } });
  });

  it('dice qué falla: una alerta que falta, un indicador distinto, un foco de más', async () => {
    const o = otros();
    expect(malos(await verificarDemo(bd, { ...o, alertas: async () => (await o.alertas()).slice(1) }))).toEqual(['Una alerta por lectura con huevos']);
    const cambiados = async (d: string, h: string) => (await o.indicadores(d, h)).map((f, i) => (i ? f : { ...f, huevos: f.huevos + 1 }));
    expect(malos(await verificarDemo(bd, { ...o, indicadores: cambiados }))).toEqual(['Indicadores semanales por zona = lista']);
    const focos = bd.geolab.collection<any>('focos');
    const { _id, ...foco } = (await focos.findOne())!;
    await focos.insertOne({ ...foco, _id: 'de-mas', huevos: foco.huevos + 1 });
    expect(malos(await verificarDemo(bd, o))).toEqual(['Focos del mapa = lecturas con huevos']);
    await focos.deleteOne({ _id: 'de-mas' });
    expect((await verificarDemo(bd, o)).ok).toBe(true);
  });

  it('no pregunta por los números mientras a un consumidor le queden eventos', async () => {
    await redis.xgroup('CREATE', 'eventos:inspecciones', 'epi-service', '0', 'MKSTREAM');
    await expect(esperarEventos(bd, redis, 0)).rejects.toThrow('Quedan eventos sin procesar');
    // El servicio puede seguir publicando lo sembrado: hasta que acabe, «$» no es el último evento
    while (await bd.db.collection('inspecciones').countDocuments({ sincronizado: false }, { limit: 1 })) await new Promise((listo) => setTimeout(listo, 200));
    await redis.xgroup('SETID', 'eventos:inspecciones', 'epi-service', '$');
    await expect(esperarEventos(bd, redis, 0)).resolves.toBeUndefined();
  }, 120_000);

  it('la previa cuenta lo que se borraría y no cambia nada', async () => {
    const inspecciones = await bd.db.collection('inspecciones').countDocuments();
    const p = await previaDemo(bd, otros());
    expect(p.inspection_db.inspecciones).toBe(inspecciones);
    expect(p.vectortrack_epi.conteos).toBe(inspecciones);
    const conHuevos = { 'formulario.huevos': { $gt: 0 } };
    expect(p.notification_db.alertas).toBe(await bd.db.collection('inspecciones').countDocuments(conHuevos));
    // Las de hace más de 30 días ya las olvidó notification-service
    const hace30 = new Date(Date.now() - 30 * 86_400_000);
    expect(p.notification_db.positivas).toBe(await bd.db.collection('inspecciones').countDocuments({ ...conHuevos, timestamp: { $gt: hace30 } }));
    expect(p.vectortrack_geolab).toMatchObject({ barrios: ZONAS.length, ovitrampas: manifiesto.trampas.length });
    expect(p.se_conserva).toEqual({ ovitrampas: 0, inspecciones: 0, reportes: 0, alertas: 0 });
    expect(await bd.db.collection('inspecciones').countDocuments()).toBe(inspecciones);
  });

  it('un reporte anulado no puede conservar la foto, ni como campo ni como archivo', async () => {
    const reportes = bd.db.collection<any>('reportes_ciudadanos');
    const uno = (await reportes.findOne({ lote: 'datos-demo', foto: { $exists: true } }))!;
    const revision = { estado: 'ANULADO', revisor_id: null, actualizado_en: new Date(), historial: [] };
    await reportes.updateOne({ _id: uno._id }, { $set: { revision } });
    expect(malos(await verificarDemo(bd, otros()))).toEqual(['Los reportes anulados no cuentan']);
    await reportes.updateOne({ _id: uno._id }, { $unset: { foto: '' } });
    expect(malos(await verificarDemo(bd, otros()))).toEqual(['Los reportes anulados no cuentan']);
    await new GridFSBucket(bd.db, { bucketName: 'fotos_reportes' }).delete(uno.foto);
    expect((await verificarDemo(bd, otros())).ok).toBe(true);
  });

  it('las intervenciones salen por la API, marcadas como simuladas', async () => {
    const get = (ruta: string, rol = 'SUPERVISOR') => request(app.getHttpServer()).get(ruta).set('Authorization', bearer(rol));
    const { body } = await get('/api/geolab/intervenciones').expect(200);
    expect(body).toMatchObject({ simulado: true, source: 'SIMULADO' });
    expect(body.datos.length).toBeGreaterThan(5);
    expect(body.datos[0]).toEqual({
      id: expect.any(String), barrio_id: expect.any(String), barrio: expect.any(String), canton: expect.any(String), zona_id: expect.any(String),
      tipo: expect.any(String), fecha: expect.any(String),
    });
    const [{ fecha }] = body.datos;
    const hasta = await get(`/api/geolab/intervenciones?hasta=${fecha}`).expect(200);
    expect(hasta.body.datos.every((i: any) => i.fecha <= fecha)).toBe(true);
    await get('/api/geolab/intervenciones', 'TECNICO').expect(403);
  });
});
