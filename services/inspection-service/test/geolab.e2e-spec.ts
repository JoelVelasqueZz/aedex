import { INestApplication } from '@nestjs/common';
import { Db } from 'mongodb';
import request from 'supertest';
import { generarDatos } from '../src/geolab/datos';
import { GeolabService } from '../src/geolab/geolab.service';
import { sembrarGeolab } from '../src/geolab/semilla';
import { Entorno, bearer, crearEntorno } from './entorno';

jest.setTimeout(240_000);

type Coord = [number, number];

/** Distancia en metros (haversine), independiente de MongoDB. */
function metros([lng1, lat1]: Coord, [lng2, lat2]: Coord): number {
  const rad = (g: number) => (g * Math.PI) / 180;
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2;
  return 2 * 6378100 * Math.asin(Math.sqrt(a));
}

describe('geolab (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let db: Db;
  const datos = generarDatos();
  const COLECCIONES = ['barrios', 'viviendas', 'ovitrampas', 'focos'];
  const PUNTO: Coord = [-79.958, -3.258]; // dentro del barrio Centro

  beforeAll(async () => {
    entorno = await crearEntorno();
    app = await entorno.iniciar();
    db = entorno.geolab;
    await sembrarGeolab(db);
  });
  afterAll(() => entorno?.cerrar());

  const get = (url: string, rol = 'SUPERVISOR') => request(app.getHttpServer()).get(url).set('Authorization', bearer(rol));
  const volcado = () => Promise.all(COLECCIONES.map((c) => db.collection(c).find().sort({ _id: 1 }).toArray()));

  it('sembrar otra vez deja exactamente los mismos documentos y retira los sobrantes', async () => {
    const antes = await volcado();
    await db.collection<{ _id: string }>('viviendas').insertOne({
      _id: 'viv-sobrante', ubicacion: { type: 'Point', coordinates: PUNTO }, barrio_id: 'barrio-01', source: 'SIMULADO',
    } as never);
    expect(await sembrarGeolab(db)).toEqual({ barrios: 5, viviendas: 300, ovitrampas: 25, focos: 12 });
    expect(await volcado()).toEqual(antes);
  });

  it('en MongoDB ningún barrio toca a otro y cada punto intersecta exactamente uno', async () => {
    const barrios = db.collection<{ _id: string; geometria: object }>('barrios');
    for (const b of await barrios.find().toArray()) {
      expect(await barrios.countDocuments({ _id: { $ne: b._id }, geometria: { $geoIntersects: { $geometry: b.geometria } } })).toBe(0);
    }
    for (const nombre of ['viviendas', 'ovitrampas', 'focos']) {
      for (const p of await db.collection(nombre).find().toArray()) {
        const dentroDe = await barrios.find({ geometria: { $geoIntersects: { $geometry: p.ubicacion } } }).toArray();
        expect([p._id, dentroDe.map((b) => b._id)]).toEqual([p._id, [p.barrio_id]]);
      }
    }
  });

  it('aborta sin escribir si los barrios se traslapan', async () => {
    const malos = generarDatos();
    malos.barrios[1] = { ...malos.barrios[1], geometria: malos.barrios[0].geometria };
    const antes = await volcado();
    await expect(sembrarGeolab(db, malos)).rejects.toThrow(/traslapan/);
    expect(await volcado()).toEqual(antes);
  });

  it('aborta sin escribir si un punto no cae en ningún barrio', async () => {
    const malos = generarDatos();
    malos.viviendas[0] = { ...malos.viviendas[0], ubicacion: { type: 'Point', coordinates: [-79.5, -3.0] } };
    const antes = await volcado();
    await expect(sembrarGeolab(db, malos)).rejects.toThrow(/viv-001.*0 barrios/);
    expect(await volcado()).toEqual(antes);
    expect((await db.listCollections().toArray()).map((c) => c.name).filter((n) => n.startsWith('tmp_'))).toEqual([]);
  });

  it('$jsonSchema y el índice 2dsphere rechazan geometrías y source inválidos', async () => {
    const barrios = db.collection<Record<string, unknown> & { _id: string }>('barrios');
    const poligono = (anillo: number[][]) => ({ type: 'Polygon', coordinates: [anillo] });
    const triangulo = [[0, 0], [1, 0], [1, 1], [0, 0]];
    const base = { _id: 'prueba', nombre: 'x', area_km2: 1, source: 'SIMULADO', geometria: poligono(triangulo) };
    // control: el documento base sí entra, así que cada rechazo se debe a su cambio
    await barrios.insertOne({ ...base });
    await barrios.deleteOne({ _id: 'prueba' });

    for (const cambio of [
      { geometria: poligono([[0, 0], [1, 0], [0, 0]]) }, // menos de 4 posiciones
      { geometria: poligono([[200, 0], [1, 0], [1, 1], [200, 0]]) }, // longitud fuera de rango
      { source: 'REAL' },
    ]) {
      await expect(barrios.insertOne({ ...base, ...cambio })).rejects.toThrow(/Document failed validation/);
    }
    for (const anillo of [
      [[0, 0], [1, 0], [1, 1], [0, 1]], // sin cerrar
      [[0, 0], [1, 1], [1, 0], [0, 1], [0, 0]], // se cruza
    ]) {
      await expect(barrios.insertOne({ ...base, geometria: poligono(anillo) })).rejects.toThrow(/geo keys/);
    }
    expect(await barrios.countDocuments()).toBe(5);
  });

  it('exige token', async () => {
    await request(app.getHttpServer()).get('/api/geolab/barrios/densidad').expect(401);
    await get('/api/geolab/barrios/densidad', 'OTRO').expect(403);
  });

  it.each([
    'geojson',
    'barrios/densidad',
    'barrios/en-punto?lng=-79.9&lat=-3.2',
    'ovitrampas/cercanas?lng=-79.9&lat=-3.2',
    'focos/foco-01/viviendas',
    'intervencion',
  ])('%s: solo SUPERVISOR y ADMIN (TECNICO recibe 403)', async (ruta) => {
    await get(`/api/geolab/${ruta}`, 'TECNICO').expect(403);
    await get(`/api/geolab/${ruta}`, 'CIUDADANO').expect(403);
  });

  it('ADMIN también puede leer', async () => {
    await get('/api/geolab/barrios/densidad', 'ADMIN').expect(200);
  });

  it('ovitrampas cercanas, ordenadas y con la distancia en metros', async () => {
    const { body } = await get(`/api/geolab/ovitrampas/cercanas?lng=${PUNTO[0]}&lat=${PUNTO[1]}&limite=5`).expect(200);
    expect(body).toMatchObject({ simulado: true, source: 'SIMULADO' });
    const esperadas = datos.ovitrampas
      .map((o) => ({ id: o._id, d: metros(PUNTO, o.ubicacion.coordinates) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 5);
    expect(body.datos.map((o: { id: string }) => o.id)).toEqual(esperadas.map((e) => e.id));
    body.datos.forEach((o: { distancia_m: number }, i: number) =>
      expect(Math.abs(o.distancia_m - esperadas[i].d)).toBeLessThan(2),
    );
    const conRadio = await get(`/api/geolab/ovitrampas/cercanas?lng=${PUNTO[0]}&lat=${PUNTO[1]}&radio=1`).expect(200);
    expect(conRadio.body.datos).toEqual([]);
    await get('/api/geolab/ovitrampas/cercanas?lng=500&lat=0').expect(400);
  });

  it('viviendas a visitar de un foco: todas las de 200 m y ninguna más', async () => {
    const foco = datos.focos[0];
    const { body } = await get(`/api/geolab/focos/${foco._id}/viviendas`).expect(200);
    const esperadas = datos.viviendas.filter((v) => metros(foco.ubicacion.coordinates, v.ubicacion.coordinates) <= 200);
    expect(esperadas.length).toBeGreaterThan(0);
    expect(body.datos).toMatchObject({ radio_m: 200, total: esperadas.length, foco: { id: foco._id, huevos: foco.huevos } });
    expect(body.datos.viviendas.map((v: { id: string }) => v.id).sort()).toEqual(esperadas.map((v) => v._id).sort());
    await get('/api/geolab/focos/foco-99/viviendas').expect(404);
    await get(`/api/geolab/focos/${foco._id}/viviendas?radio=5000`).expect(400);
  });

  it('plan de intervención: viviendas únicas y repetidas entre radios', async () => {
    const { body } = await get('/api/geolab/intervencion?radio=300').expect(200);
    const veces = datos.viviendas.map(
      (v) => datos.focos.filter((f) => metros(f.ubicacion.coordinates, v.ubicacion.coordinates) <= 300).length,
    );
    expect(body.datos.focos).toHaveLength(12);
    expect(body.datos.viviendas_unicas).toBe(veces.filter((n) => n > 0).length);
    expect(body.datos.en_mas_de_un_radio).toBe(veces.filter((n) => n > 1).length);
  });

  it('densidad de focos por barrio, de mayor a menor', async () => {
    const { body } = await get('/api/geolab/barrios/densidad').expect(200);
    const suma = (k: string) => body.datos.reduce((s: number, b: Record<string, number>) => s + b[k], 0);
    expect([body.datos.length, suma('focos'), suma('viviendas'), suma('huevos')])
      .toEqual([5, 12, 300, datos.focos.reduce((s, f) => s + f.huevos, 0)]);
    const densidades = body.datos.map((b: { focos_por_km2: number }) => b.focos_por_km2);
    expect(densidades).toEqual([...densidades].sort((a, b) => b - a));
    for (const b of body.datos) expect(b.focos_por_km2).toBeCloseTo(b.focos / b.area_km2, 2);
  });

  it('barrio que contiene un punto', async () => {
    const dentro = await get(`/api/geolab/barrios/en-punto?lng=${PUNTO[0]}&lat=${PUNTO[1]}`).expect(200);
    expect(dentro.body.datos).toMatchObject({ id: 'barrio-01', nombre: expect.stringContaining('Centro') });
    const fuera = await get('/api/geolab/barrios/en-punto?lng=-79.5&lat=-3.0').expect(200);
    expect(fuera.body.datos).toBeNull();
  });

  it('viviendas dentro de un barrio ($geoWithin) y de un círculo ($centerSphere)', async () => {
    const servicio = app.get(GeolabService);
    const enBarrio = await servicio.viviendasEnBarrio('barrio-01');
    expect(enBarrio).toHaveLength(await db.collection('viviendas').countDocuments({ barrio_id: 'barrio-01' }));
    const enCirculo = await servicio.viviendasEnCirculo(PUNTO[0], PUNTO[1], 250);
    expect(enCirculo.map((v) => v.id).sort()).toEqual(
      datos.viviendas.filter((v) => metros(PUNTO, v.ubicacion.coordinates) <= 250).map((v) => v._id).sort(),
    );
  });

  it('GeoJSON listo para Leaflet, completo o por capas', async () => {
    const { body } = await get('/api/geolab/geojson').expect(200);
    expect(body).toMatchObject({ type: 'FeatureCollection', simulado: true });
    expect(body.features).toHaveLength(5 + 300 + 25 + 12);
    const focos = await get('/api/geolab/geojson?capas=focos,barrios').expect(200);
    expect(focos.body.features).toHaveLength(17);
    await get('/api/geolab/geojson?capas=otra').expect(400);
  });

  describe('filtros de solo lectura (H4b)', () => {
    type F = { id: string; properties: Record<string, any> };
    const geojson = async (query: string): Promise<F[]> =>
      (await get(`/api/geolab/geojson?${query}`).expect(200)).body.features;
    const de = (fs: F[], capa: string) => fs.filter((f) => f.properties.capa === capa);
    const ids = (fs: F[]) => fs.map((f) => f.id).sort();
    const DESDE = '2026-11-20T00:00:00.000Z';
    const HASTA = '2026-12-05T23:59:59.999Z';
    // barrio_id lo asigna la siembra, así que el esperado sale de la base
    const sembrados = (capa: string, filtro = {}) =>
      db.collection<{ _id: string; barrio_id: string; ovitrampa_id?: string }>(capa).find(filtro).toArray();
    const enPeriodo = () => datos.focos.filter((f) => f.fecha >= new Date(DESDE) && f.fecha <= new Date(HASTA));

    it('las ovitrampas traen cuántos focos tienen y la suma de huevos', async () => {
      const ovitrampas = de(await geojson('capas=ovitrampas'), 'ovitrampas');
      expect(ovitrampas).toHaveLength(25);
      for (const o of ovitrampas) {
        const suyos = datos.focos.filter((f) => f.ovitrampa_id === o.id);
        expect([o.id, o.properties.focos, o.properties.huevos]).toEqual([
          o.id, suyos.length, suyos.reduce((s, f) => s + f.huevos, 0),
        ]);
      }
    });

    it('barrio filtra los puntos, pero los barrios se devuelven todos', async () => {
      const fs = await geojson('barrio=barrio-02');
      expect(de(fs, 'barrios')).toHaveLength(5);
      for (const capa of ['viviendas', 'ovitrampas', 'focos'] as const) {
        const esperados = (await sembrados(capa, { barrio_id: 'barrio-02' })).map((p) => p._id).sort();
        expect(esperados.length).toBeGreaterThan(0);
        expect([capa, ids(de(fs, capa))]).toEqual([capa, esperados]);
      }
    });

    it('desde y hasta filtran los focos y los agregados de las ovitrampas', async () => {
      const fs = await geojson(`capas=focos,ovitrampas&desde=${DESDE}&hasta=${HASTA}`);
      expect(enPeriodo().length).toBeGreaterThan(0);
      expect(enPeriodo().length).toBeLessThan(12);
      expect(ids(de(fs, 'focos'))).toEqual(enPeriodo().map((f) => f._id).sort());
      expect(de(fs, 'ovitrampas').reduce((s, o) => s + o.properties.focos, 0)).toBe(enPeriodo().length);
    });

    it('huevos_min y huevos_max filtran focos y ovitrampas por su suma', async () => {
      const fs = await geojson('capas=focos,ovitrampas&huevos_min=40&huevos_max=80');
      const focos = datos.focos.filter((f) => f.huevos >= 40 && f.huevos <= 80);
      expect(ids(de(fs, 'focos'))).toEqual(focos.map((f) => f._id).sort());
      for (const o of de(fs, 'ovitrampas')) {
        expect(o.properties.huevos).toBeGreaterThanOrEqual(40);
        expect(o.properties.huevos).toBeLessThanOrEqual(80);
      }
      const sinFocos = de(await geojson('capas=ovitrampas&huevos_max=0'), 'ovitrampas');
      expect(sinFocos).toHaveLength(25 - new Set(datos.focos.map((f) => f.ovitrampa_id)).size);
    });

    it.each([
      'desde=ayer',
      'hasta=2026-13-40',
      'desde=2026-12-05&hasta=2026-11-01',
      'huevos_min=-1',
      'huevos_min=abc',
      'huevos_min=50&huevos_max=10',
      'barrio=%7B%22%24ne%22%3Anull%7D',
    ])('rechaza %s con 400', async (query) => {
      await get(`/api/geolab/geojson?${query}`).expect(400);
    });

    it('densidad añade ovitrampas, ovitrampas con focos y huevos por km²', async () => {
      const { body } = await get('/api/geolab/barrios/densidad').expect(200);
      for (const b of body.datos) {
        const focos = await sembrados('focos', { barrio_id: b.barrio_id });
        expect(b.ovitrampas).toBe((await sembrados('ovitrampas', { barrio_id: b.barrio_id })).length);
        expect(b.ovitrampas_con_focos).toBe(new Set(focos.map((f) => f.ovitrampa_id)).size);
        expect(b.huevos_por_km2).toBeCloseTo(b.huevos / b.area_km2, 2);
      }
    });

    it('densidad de un periodo cuenta solo sus focos y no pierde barrios', async () => {
      const { body } = await get(`/api/geolab/barrios/densidad?desde=${DESDE}&hasta=${HASTA}`).expect(200);
      expect(body.datos).toHaveLength(5);
      expect(body.datos.reduce((s: number, b: { focos: number }) => s + b.focos, 0)).toBe(enPeriodo().length);
      expect(body.datos.reduce((s: number, b: { huevos: number }) => s + b.huevos, 0))
        .toBe(enPeriodo().reduce((s, f) => s + f.huevos, 0));
      await get('/api/geolab/barrios/densidad?desde=nunca').expect(400);
      await get(`/api/geolab/barrios/densidad?desde=${DESDE}`, 'TECNICO').expect(403);
    });
  });
});
