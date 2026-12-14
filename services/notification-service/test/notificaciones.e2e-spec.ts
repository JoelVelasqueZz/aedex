import { INestApplication } from '@nestjs/common';
import Redis from 'ioredis';
import { randomUUID } from 'node:crypto';
import { aObjeto } from '../src/redis';
import { bearer, crearEntorno, Entorno, eventualmente } from './entorno';

jest.setTimeout(180_000);

const STREAM = 'eventos:inspecciones';
const DLQ = 'eventos:inspecciones:dlq:notification';
const GRUPO = 'notification-service';
const DIA = 86_400_000;

/** Lunes 00:00 UTC de hace dos semanas: fechas pasadas y recientes (el TTL no las borra). */
const LUNES = (() => {
  const hoy = new Date();
  const lunes = Date.UTC(hoy.getUTCFullYear(), hoy.getUTCMonth(), hoy.getUTCDate()) - ((hoy.getUTCDay() + 6) % 7) * DIA;
  return lunes - 14 * DIA;
})();
const fecha = (dias: number, horas = 0) => new Date(LUNES + dias * DIA + horas * 3_600_000).toISOString();

describe('notificaciones (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    entorno = await crearEntorno();
    ({ app, url } = await entorno.iniciar());
  });
  afterAll(async () => {
    await entorno?.cerrar();
  });

  /** Publica inspection.created y espera a que el servicio lo confirme. */
  const publicar = async (extra: Record<string, string> = {}) => {
    const campos = {
      evento: 'inspection.created',
      inspeccion_id: randomUUID(),
      objeto_id: randomUUID(),
      zona_id: 'z-centro',
      tipo: 'OVITRAMPA',
      huevos: '37',
      timestamp: new Date().toISOString(),
      ...extra,
    };
    const id = await entorno.redis.xadd(STREAM, '*', ...Object.entries(campos).flat());
    await eventualmente(async () => {
      const grupos = (await entorno.redis.xinfo('GROUPS', STREAM)) as unknown[][];
      const grupo = grupos.map((g) => aObjeto(g as string[])).find((g) => g.name === GRUPO)!;
      expect(grupo['last-delivered-id'] >= id!).toBe(true);
      expect(Number(grupo.pending)).toBe(0);
    });
    return campos;
  };
  const alertas = (filtro: Record<string, unknown>) => entorno.db.collection('alertas').find(filtro).toArray();
  const reincidencias = (zona_id: string) => alertas({ zona_id, regla: 'ZONA_REINCIDENTE' });
  const get = (ruta: string, authorization = bearer('SUPERVISOR')) =>
    fetch(url + ruta, { headers: { authorization } });
  const lista = async (consulta = ''): Promise<any> => (await get(`/api/notificaciones${consulta}`)).json();

  describe('reglas', () => {
    it('crea la alerta, la anuncia por Pub/Sub y publica alert.raised', async () => {
      const oyente: Redis = entorno.redis.duplicate();
      const mensajes: string[] = [];
      oyente.on('message', (_, m) => mensajes.push(m));
      await oyente.subscribe('alertas');

      const e = await publicar({ zona_id: 'z-a' });
      const { items } = await lista('?zona_id=z-a');
      expect(items).toEqual([
        {
          id: expect.any(String),
          regla: 'OVITRAMPA_POSITIVA',
          severidad: 'MEDIA',
          zona_id: 'z-a',
          objeto_id: e.objeto_id,
          inspeccion_id: e.inspeccion_id,
          huevos: 37,
          mensaje: 'Ovitrampa con 37 huevos',
          ocurrida_en: e.timestamp,
          creada_en: expect.any(String),
        },
      ]);
      await eventualmente(async () => expect(mensajes.map((m) => JSON.parse(m))).toContainEqual(items[0]));
      const eventos = (await entorno.redis.xrange('eventos:alertas', '-', '+')).map(([, c]) => aObjeto(c));
      expect(eventos).toContainEqual({
        evento: 'alert.raised',
        alerta_id: items[0].id,
        regla: 'OVITRAMPA_POSITIVA',
        severidad: 'MEDIA',
        zona_id: 'z-a',
        timestamp: items[0].creada_en,
      });
      oyente.disconnect();
    });

    it('el mismo evento entregado dos veces deja una sola alerta', async () => {
      const e = await publicar({ zona_id: 'z-doble' });
      await publicar(e);
      expect(await alertas({ inspeccion_id: e.inspeccion_id })).toHaveLength(1);
    });

    it('sin huevos no hay alerta; un criadero con huevos es ALTA', async () => {
      await publicar({ zona_id: 'z-criadero', huevos: '0' });
      await publicar({ zona_id: 'z-criadero', tipo: 'PUNTO_CRITICO', huevos: '2' });
      expect(await alertas({ zona_id: 'z-criadero' })).toEqual([
        expect.objectContaining({ regla: 'CRIADERO_CON_HUEVOS', severidad: 'ALTA' }),
      ]);
    });

    it('tres ovitrampas distintas en 7 días: una alerta CRITICA, que no se repite en la semana', async () => {
      const zona_id = 'z-reincide';
      const trampa = randomUUID();
      for (const dias of [0, 1]) await publicar({ zona_id, objeto_id: trampa, timestamp: fecha(dias) });
      await publicar({ zona_id, timestamp: fecha(2) });
      expect(await reincidencias(zona_id)).toHaveLength(0); // solo dos distintas

      const tercera = await publicar({ zona_id, timestamp: fecha(3) });
      await publicar({ zona_id, timestamp: fecha(4) });
      const [alerta, ...otras] = await reincidencias(zona_id);
      expect(otras).toHaveLength(0);
      expect(alerta).toMatchObject({ severidad: 'CRITICA', ovitrampas: 3, inspeccion_id: tercera.inspeccion_id });
    });

    it('límite de semana: domingo 23:00 y lunes 01:00 comparten ventana y avisan en cada semana', async () => {
      const zona_id = 'z-limite';
      await publicar({ zona_id, timestamp: fecha(3) }); // jueves
      await publicar({ zona_id, timestamp: fecha(4) }); // viernes
      await publicar({ zona_id, timestamp: fecha(6, 23) }); // domingo 23:00
      expect(await reincidencias(zona_id)).toHaveLength(1);

      await publicar({ zona_id, timestamp: fecha(7, 1) }); // lunes 01:00, otra semana ISO
      const [primera, segunda] = await reincidencias(zona_id);
      expect([primera.semana, segunda.semana]).toEqual([expect.any(String), expect.any(String)]);
      expect(primera.semana).not.toBe(segunda.semana);

      await publicar({ zona_id, timestamp: fecha(8) });
      expect(await reincidencias(zona_id)).toHaveLength(2);
    });

    it('tres positivas repartidas en 8 días no avisan', async () => {
      for (const dias of [0, 4, 8]) await publicar({ zona_id: 'z-ocho', timestamp: fecha(dias) });
      expect(await reincidencias('z-ocho')).toHaveLength(0);
    });

    it('si llegan desordenadas (registro sin señal) también avisa', async () => {
      for (const dias of [4, 0, 2]) await publicar({ zona_id: 'z-desorden', timestamp: fecha(dias) });
      expect(await reincidencias('z-desorden')).toHaveLength(1);
    });

    it('un evento inválido termina en la cola de errores y se confirma', async () => {
      const malo = await publicar({ zona_id: 'z-mala', huevos: 'muchos' });
      const cola = (await entorno.redis.xrange(DLQ, '-', '+')).map(([, c]) => aObjeto(c));
      expect(cola).toContainEqual(expect.objectContaining({ inspeccion_id: malo.inspeccion_id, error: expect.any(String) }));
      expect(await alertas({ zona_id: 'z-mala' })).toHaveLength(0);
    });
  });

  describe('API', () => {
    it('exige token y rol SUPERVISOR o ADMIN', async () => {
      for (const ruta of ['/api/notificaciones', '/api/notificaciones/stream']) {
        expect((await fetch(url + ruta)).status).toBe(401);
        expect((await get(ruta, bearer('TECNICO'))).status).toBe(403);
        expect((await get(ruta, bearer('CIUDADANO'))).status).toBe(403);
      }
      expect((await get('/api/notificaciones', bearer('ADMIN'))).status).toBe(200);
    });

    it('pagina de la más nueva a la más antigua y filtra', async () => {
      for (const huevos of ['1', '25', '60']) await publicar({ zona_id: 'z-pagina', huevos, tipo: 'OVITRAMPA' });
      const primera = await lista('?zona_id=z-pagina&tamano=2');
      expect(primera).toMatchObject({ pagina: 1, tamano: 2 });
      expect(primera.total).toBeGreaterThanOrEqual(3);
      expect(primera.items).toHaveLength(2);
      expect(primera.items[0].creada_en >= primera.items[1].creada_en).toBe(true);

      const altas = await lista('?zona_id=z-pagina&severidad=ALTA');
      expect(altas.items).toEqual([expect.objectContaining({ huevos: 60 })]);
    });

    it.each(['tamano=0', 'tamano=101', 'pagina=0', 'severidad=GRAVE', 'otra=1'])('400 con %s', async (consulta) => {
      expect((await get(`/api/notificaciones?${consulta}`)).status).toBe(400);
    });

    it('publica los umbrales de severidad que usan las reglas, solo para SUPERVISOR y ADMIN', async () => {
      const res = await get('/api/notificaciones/umbrales', bearer('ADMIN'));
      expect([res.status, await res.json()]).toEqual([200, { media: 20, alta: 50 }]);
      expect((await get('/api/notificaciones/umbrales', bearer('TECNICO'))).status).toBe(403);
      expect((await get('/api/notificaciones/umbrales', '')).status).toBe(401);
    });

    it('GET /health', async () => {
      expect(await (await fetch(`${url}/health`)).json()).toEqual({ status: 'ok' });
    });
  });

  describe('SSE', () => {
    /** Abre el stream y acumula lo que llega. */
    const abrir = async (cabeceras: Record<string, string> = {}) => {
      const control = new AbortController();
      const res = await fetch(`${url}/api/notificaciones/stream`, {
        headers: { authorization: bearer('SUPERVISOR'), ...cabeceras },
        signal: control.signal,
      });
      let texto = '';
      let terminado = false;
      const fin = (async () => {
        for await (const trozo of res.body as AsyncIterable<Uint8Array>) texto += Buffer.from(trozo).toString();
        terminado = true;
      })().catch(() => undefined);
      const recibidas = () =>
        [...texto.matchAll(/^id: (.+)\nevent: alerta\ndata: (.+)$/gm)].map((m) => ({ id: m[1], ...JSON.parse(m[2]) }));
      return { res, recibidas, terminado: () => terminado, cerrar: () => (control.abort(), fin) };
    };

    it('entrega en vivo las alertas nuevas, sin datos personales', async () => {
      const sse = await abrir();
      expect(sse.res.headers.get('content-type')).toContain('text/event-stream');
      const e = await publicar({ zona_id: 'z-vivo' });
      await eventualmente(async () => expect(sse.recibidas()).toHaveLength(1));
      const [alerta] = sse.recibidas();
      expect(alerta).toMatchObject({ inspeccion_id: e.inspeccion_id, regla: 'OVITRAMPA_POSITIVA' });
      expect(Object.keys(alerta).sort()).toEqual(
        ['creada_en', 'huevos', 'id', 'inspeccion_id', 'mensaje', 'objeto_id', 'ocurrida_en', 'regla', 'severidad', 'zona_id'],
      );
      await sse.cerrar();
    });

    it('con Last-Event-ID repite lo que se perdió', async () => {
      await publicar({ zona_id: 'z-antes' });
      const [{ id }] = (await lista('?zona_id=z-antes')).items;
      const perdida = await publicar({ zona_id: 'z-perdida' });
      const sse = await abrir({ 'last-event-id': id });
      await eventualmente(async () =>
        expect(sse.recibidas().map((a) => a.inspeccion_id)).toEqual([perdida.inspeccion_id]),
      );
      await sse.cerrar();
    });

    it('cierra la conexión cuando vence el token', async () => {
      const sse = await abrir({ authorization: bearer('SUPERVISOR', '2s') });
      await eventualmente(async () => expect(sse.terminado()).toBe(true), 8_000);
    });

    it('apagar el servicio cierra los streams abiertos', async () => {
      const sse = await abrir();
      await app.close();
      await eventualmente(async () => expect(sse.terminado()).toBe(true));
      await sse.cerrar();
    });
  });
});
