import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { restar, semanaDe } from '../src/semana';
import { Entorno, crearEntorno, eventualmente } from './entorno';

jest.setTimeout(240_000);

const MACHALA = '070150';
const EL_RETIRO = '070152';
const DIA = 86_400_000;
const punto = { type: 'Point', coordinates: [-79.9554, -3.2581] };

describe('/api/publico (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  const actual = semanaDe(new Date());
  const enPeriodo = new Date(restar(actual, 1).desde.getTime() + DIA);

  // Sin cabecera Authorization a propósito
  const get = (ruta: string) => request(app.getHttpServer()).get(`/api/publico/${ruta}`);

  async function ovitrampa(parroquia_id: string, huevos: number | null, cuando = enPeriodo) {
    const _id = randomUUID();
    await entorno.db.collection<any>('trampas').insertOne({
      _id, nombre: `OV-${_id.slice(0, 4)}`, tipo: 'OVITRAMPA', estado: 'ACTIVO', zona_id: 'z-a', ubicacion: punto, parroquia_id, actualizado_en: new Date(),
    });
    if (huevos === null) return;
    await entorno.db.collection<any>('inspecciones').insertOne({
      _id: randomUUID(), objeto_id: _id, tipo: 'OVITRAMPA', zona_id: 'z-a', tecnico_id: 4242, canal: 'QR', timestamp: cuando, gps: punto,
      validacion: { firma_ok: true, manual: false, en_geocerca: true },
      formulario: { estado: 'CON_AGUA', huevos }, fotos: [], sincronizado: true, capturada_offline: false, recibido_en: new Date(),
    });
  }

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar({});
    // Machala: 5 leídas, 1 con huevos. El Retiro: 4 leídas, todas con huevos, y una sin leer
    for (const huevos of [731, 0, 0, 0, 0]) await ovitrampa(MACHALA, huevos);
    for (const huevos of [731, 731, 731, 731, null]) await ovitrampa(EL_RETIRO, huevos);
    // La semana en curso y la quinta hacia atrás quedan fuera
    await ovitrampa(MACHALA, 731, new Date(actual.desde.getTime() + 1000));
    await ovitrampa(MACHALA, 731, new Date(restar(actual, 4).desde.getTime() - 1000));
  });
  afterAll(() => entorno?.cerrar());

  it('sin sesión: niveles por cantón y parroquia, sin una sola cifra, punto ni persona', async () => {
    const { body, headers } = await get('mapa').expect(200);
    expect(headers['cache-control']).toBe('public, max-age=300');
    expect(Object.keys(body).sort()).toEqual(['cantones', 'desde', 'hasta', 'minimo', 'origen', 'parroquias']);
    expect(body).toMatchObject({ origen: 'SIMULADO', minimo: 5 });
    expect([body.cantones.length, body.parroquias.length]).toEqual([14, 64]);
    for (const c of body.cantones) expect(Object.keys(c).sort()).toEqual(['canton', 'nivel']);
    for (const p of body.parroquias) expect(Object.keys(p).sort()).toEqual(['canton', 'codigo', 'nivel', 'nombre']);
    expect(JSON.stringify(body)).not.toMatch(/731|4242|79\.95|OV-|z-a/);
  });

  it('con 5 leídas la parroquia se ve; con 4 no, pero sí suma en su cantón', async () => {
    const { body } = await get('mapa').expect(200);
    const nivel = (codigo: string) => body.parroquias.find((p: any) => p.codigo === codigo).nivel;
    expect([nivel(MACHALA), nivel(EL_RETIRO)]).toEqual(['1', 'sin']);
    // 5 de 9 con huevos; sin El Retiro sería 1 de 5
    expect(body.cantones.find((c: any) => c.canton === 'Machala').nivel).toBe('3');
    expect(body.cantones.find((c: any) => c.canton === 'Pasaje').nivel).toBe('sin');
  });

  it('cubre 4 semanas cerradas, de domingo a sábado', async () => {
    const { body } = await get('mapa').expect(200);
    const [desde, hasta] = [body.desde, body.hasta].map((d: string) => new Date(`${d}T00:00:00Z`));
    expect([desde.getUTCDay(), hasta.getUTCDay(), (hasta.getTime() - desde.getTime()) / DIA]).toEqual([0, 6, 27]);
    expect(hasta.getTime()).toBeLessThan(actual.desde.getTime());
  });

  it('los contornos son los 64 oficiales, con su fuente y sin las urbanas', async () => {
    const { body } = await get('contornos').expect(200);
    expect(body.parroquias).toHaveLength(64);
    expect(body.licencia).toContain('CC BY 4.0');
    expect(Object.keys(body.parroquias[0]).sort()).toEqual(['canton', 'id', 'nombre', 'poligonos']);
    // Todas dentro de El Oro y con cuatro decimales como mucho
    for (const [lng, lat] of body.parroquias.flatMap((p: any) => p.poligonos.flat(2))) {
      expect(lng > -80.6 && lng < -79.2 && lat > -4 && lat < -3).toBe(true);
      expect([lng, lat].every((v) => /^-\d+(\.\d{1,4})?$/.test(String(v)))).toBe(true);
    }
  });

  it('se sirve de Redis mientras no vence; un valor dañado se rehace', async () => {
    const clave = `cache:publico:mapa:${restar(actual, 1).id}`;
    await eventualmente(async () => {
      await get('mapa').expect(200);
      expect(await entorno.redis.ttl(clave)).toBeGreaterThan(0);
    });
    expect(await entorno.redis.ttl(clave)).toBeLessThanOrEqual(600);
    await get('contornos').expect(200);
    expect(await entorno.redis.ttl('cache:publico:contornos')).toBeGreaterThan(600);

    await entorno.redis.set(clave, '{"de":"redis"}', 'EX', 60);
    expect((await get('mapa').expect(200)).body).toEqual({ de: 'redis' });
    await entorno.redis.set(clave, '{roto', 'EX', 60);
    expect((await get('mapa').expect(200)).body.cantones).toHaveLength(14);
    expect(JSON.parse((await entorno.redis.get(clave))!).minimo).toBe(5);
  });

  it('no admite parámetros que cambien el periodo, ni abre lo del personal', async () => {
    const normal = (await get('mapa').expect(200)).body;
    expect((await get('mapa?desde=2020-01-01&minimo=1').expect(200)).body).toEqual(normal);
    await request(app.getHttpServer()).get('/api/parroquias/resumen').expect(401);
    await request(app.getHttpServer()).get('/api/parroquias/geojson').expect(401);
    await request(app.getHttpServer()).post('/api/publico/mapa').expect(404);
  });
});
