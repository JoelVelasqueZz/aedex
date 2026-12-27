import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { CATALOGO } from '../src/demo/catalogo';
import { borrarDemo, sembrarDemo } from '../src/demo/siembra';
import { EventosService } from '../src/eventos/eventos.service';
import { arrancar, cuadrado, Entorno, token } from './apoyo';

jest.setTimeout(240_000);

const AQUI = { lat: -3.2581, lng: -79.9554, precision: 8 };
const ALLI = { lat: -3.2561, lng: -79.9534, precision: 5 };
const hace = (ms: number) => new Date(Date.now() - ms).toISOString();
const MINUTO = 60_000;
const DIA = 86_400_000;

describe('instalación y reubicación por escaneo (e2e)', () => {
  let e: Entorno;

  const nueva = async (): Promise<string> => {
    const r = await e.http().post('/api/objetos/lotes').set('Authorization', token('SUPERVISOR'))
      .send({ id: randomUUID(), cantidad: 1 }).expect(201);
    return r.body.trampas[0].id;
  };
  const cuerpo = (objetoId: string, cambios: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    firma: e.firma.firmar(objetoId),
    gps: AQUI,
    capturado_en: hace(MINUTO),
    capturado_offline: false,
    ...cambios,
  });
  const enviar = (accion: string, objetoId: string, datos: object, rol: string, sub = '1', app?: INestApplication) =>
    e.http(app).post(`/api/objetos/${objetoId}/${accion}`).set('Authorization', token(rol, sub)).send(datos);
  const instalar = (id: string, datos: object = cuerpo(id), rol = 'TECNICO', sub = '5', app?: INestApplication) =>
    enviar('instalacion', id, datos, rol, sub, app);
  const reubicar = (id: string, datos: object = cuerpo(id, { gps: ALLI }), rol = 'SUPERVISOR') =>
    enviar('reubicacion', id, datos, rol, '9');
  const cambiar = (id: string, datos: object) =>
    e.http().patch(`/api/objetos/${id}`).set('Authorization', token('ADMIN', '3')).send(datos);
  const ver = async (id: string) =>
    (await e.http().get(`/api/objetos/${id}`).set('Authorization', token('ADMIN')).expect(200)).body;
  const movimientos = async (id: string) =>
    (await e.http().get(`/api/objetos/${id}/movimientos`).set('Authorization', token('SUPERVISOR')).expect(200)).body;
  const verificar = async (id: string, firma = e.firma.firmar(id), app?: INestApplication) =>
    (await e.http(app).post('/api/etiquetas/verificar').set('Authorization', token('TECNICO')).send({ objeto_id: id, firma }).expect(200)).body;

  beforeAll(async () => {
    e = await arrancar();
    const zona = (id: string, geom: object) =>
      e.http().post('/api/zonas').set('Authorization', token('ADMIN'))
        .send({ id, nombre: id, parroquia: 'Machala', geom }).expect(201);
    await zona('z-amplia', cuadrado(-80, -3.3, 0.1));
    await zona('z-centro', cuadrado(-79.97, -3.27, 0.03));
  });
  afterAll(() => e?.cerrar());

  describe('primer escaneo', () => {
    it('fija la ubicación, la zona más pequeña y la fecha, y publica un solo evento', async () => {
      const id = await nueva();
      expect(await e.eventosDe(id)).toHaveLength(0);
      const datos = cuerpo(id);

      const r = await instalar(id, datos).expect(201);

      expect(r.body).toMatchObject({
        id, estado: 'ACTIVO', zona_id: 'z-centro', instalado_en: datos.capturado_en,
        ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] },
      });
      const eventos = await e.eventosDe(id);
      expect(eventos).toHaveLength(1);
      expect(eventos[0]).toMatchObject({ evento: 'tag.registered', estado: 'ACTIVO', zona_id: 'z-centro' });
      expect(JSON.parse(eventos[0].ubicacion).coordinates).toEqual([AQUI.lng, AQUI.lat]);
    });

    it('el evento dice cuándo se instaló, y no cambia al reubicarla', async () => {
      const id = await nueva();
      const datos = cuerpo(id);
      await instalar(id, datos).expect(201);
      await reubicar(id).expect(201);
      expect((await e.eventosDe(id)).map((ev) => ev.instalada_en)).toEqual([datos.capturado_en, datos.capturado_en]);
    });

    it('el evento de una registrada con coordenadas no lleva esa fecha', async () => {
      const r = await e.http().post('/api/objetos').set('Authorization', token('ADMIN'))
        .send({ tipo: 'OVITRAMPA', nombre: 'OV-coordenadas', ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] } }).expect(201);
      expect((await e.eventosDe(r.body.id))[0]).not.toHaveProperty('instalada_en');
    });

    it('queda en el historial con el usuario del token', async () => {
      const id = await nueva();
      const datos = cuerpo(id, { capturado_offline: true });
      await instalar(id, datos, 'TECNICO', '42').expect(201);
      const lista = await movimientos(id);
      expect(lista).toHaveLength(1);
      expect(lista[0]).toMatchObject({
        id: datos.id, tipo: 'INSTALACION', usuario_id: 42, precision_m: 8, capturado_en: datos.capturado_en,
        capturado_offline: true, ubicacion_anterior: null, zona_anterior: null, zona_id: 'z-centro',
        ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] },
      });
    });

    it('no acepta el usuario en el cuerpo', async () => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { usuario_id: 1 })).expect(400);
    });

    it('repetir el mismo envío devuelve 200, no cambia nada y vuelve a publicar', async () => {
      const id = await nueva();
      const datos = cuerpo(id);
      const primera = await instalar(id, datos).expect(201);
      const segunda = await instalar(id, { ...datos, gps: ALLI }).expect(200);
      expect(segunda.body).toEqual(primera.body);
      expect(await movimientos(id)).toHaveLength(1);
      expect(await e.eventosDe(id)).toHaveLength(2);
    });

    it('un envío ya guardado se reconoce aunque la hora haya caducado', async () => {
      const id = await nueva();
      const datos = cuerpo(id);
      await instalar(id, datos).expect(201);
      await instalar(id, { ...datos, capturado_en: hace(20 * DIA) }).expect(200);
    });

    it('otro escaneo no pisa la ubicación', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      const r = await instalar(id, cuerpo(id, { gps: ALLI })).expect(409);
      expect(r.body.message).toMatch(/Ya está instalada desde el/);
      expect((await ver(id)).ubicacion.coordinates).toEqual([AQUI.lng, AQUI.lat]);
    });

    it('con dos técnicos a la vez gana uno solo', async () => {
      const id = await nueva();
      const dos = await Promise.all([instalar(id, cuerpo(id), 'TECNICO', '5'), instalar(id, cuerpo(id, { gps: ALLI }), 'TECNICO', '6')]);
      expect(dos.map((r) => r.status).sort()).toEqual([201, 409]);
      expect(await movimientos(id)).toHaveLength(1);
    });

    it('el mismo envío dos veces a la vez se guarda una sola vez', async () => {
      const id = await nueva();
      const datos = cuerpo(id);
      const dos = await Promise.all([instalar(id, datos), instalar(id, datos)]);
      expect(dos.map((r) => r.status).sort()).toEqual([200, 201]);
      expect(await movimientos(id)).toHaveLength(1);
    });

    it('el id de un envío no sirve para otra trampa ni para otro usuario', async () => {
      const [a, b] = [await nueva(), await nueva()];
      const datos = cuerpo(a);
      await instalar(a, datos).expect(201);
      await instalar(b, cuerpo(b, { id: datos.id })).expect(409);
      expect((await ver(b)).estado).toBe('SIN_INSTALAR');
      await instalar(a, datos, 'TECNICO', '6').expect(409);
    });

    it('una trampa creada con coordenadas ya cuenta como instalada', async () => {
      const o = await e.http().post('/api/objetos').set('Authorization', token('ADMIN'))
        .send({ tipo: 'OVITRAMPA', nombre: 'A-MANO', ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] } }).expect(201);
      await e.http().post(`/api/objetos/${o.body.id}/etiquetas`).set('Authorization', token('ADMIN')).send({ canal: 'QR' }).expect(201);
      await instalar(o.body.id).expect(409);
    });
  });

  describe('comprobaciones', () => {
    it('la firma falsa se rechaza', async () => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { firma: e.firma.firmar(randomUUID()) })).expect(403);
      expect((await ver(id)).estado).toBe('SIN_INSTALAR');
    });

    it('una etiqueta desactivada no instala', async () => {
      const id = await nueva();
      await e.ds.query('UPDATE etiqueta SET activa = false WHERE objeto_id = $1', [id]);
      await instalar(id).expect(403);
    });

    it('15 m pasa y 15,1 m no, y dice ambos valores', async () => {
      const id = await nueva();
      const r = await instalar(id, cuerpo(id, { gps: { ...AQUI, precision: 15.1 } })).expect(422);
      expect(r.body).toMatchObject({ precision_m: 15.1, precision_max_m: 15 });
      expect(r.body.message).toContain('15,1 m');
      await instalar(id, cuerpo(id, { gps: { ...AQUI, precision: 15 } })).expect(201);
    });

    it.each([[undefined], [0], [-3], ['8'], [null]])('la precisión %p no es una medida', async (precision) => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { gps: { ...AQUI, precision } })).expect(400);
    });

    it('el límite se cambia por entorno y la app lo recibe al verificar', async () => {
      const id = await nueva();
      expect((await verificar(id)).precision_max_m).toBe(15);
      const app = await e.crearApp({ INSTALACION_PRECISION_MAX_M: '40' });
      expect((await verificar(id, 'falsa', app)).precision_max_m).toBe(40);
      await instalar(id, cuerpo(id, { gps: { ...AQUI, precision: 35 } }), 'TECNICO', '5', app).expect(201);
    });

    it('la hora no puede estar en el futuro ni tener más de 7 días', async () => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { capturado_en: hace(-6 * MINUTO) })).expect(422);
      await instalar(id, cuerpo(id, { capturado_en: hace(7 * DIA + MINUTO) })).expect(422);
      await instalar(id, cuerpo(id, { capturado_en: hace(7 * DIA - MINUTO), capturado_offline: true })).expect(201);
    });

    it('la hora necesita zona horaria', async () => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { capturado_en: '2026-12-22T10:00:00' })).expect(400);
    });

    it('fuera de toda zona se rechaza y sigue sin instalar', async () => {
      const id = await nueva();
      await instalar(id, cuerpo(id, { gps: { lat: -2, lng: -79, precision: 5 } })).expect(422);
      expect((await ver(id)).estado).toBe('SIN_INSTALAR');
      expect(await movimientos(id)).toHaveLength(0);
    });

    it('un objeto que no existe es 409, no 404: la cola del teléfono reintentaría un 404 siempre', async () => {
      const id = randomUUID();
      await instalar(id).expect(409);
      await reubicar(id).expect(409);
    });

    it('cada acción es de su rol', async () => {
      const id = await nueva();
      for (const rol of ['SUPERVISOR', 'ADMIN', 'CIUDADANO']) await instalar(id, cuerpo(id), rol).expect(403);
      for (const rol of ['TECNICO', 'CIUDADANO']) {
        await reubicar(id, cuerpo(id), rol).expect(403);
        await e.http().get(`/api/objetos/${id}/movimientos`).set('Authorization', token(rol)).expect(403);
      }
    });

    it('verificar reconoce una sin instalar', async () => {
      const id = await nueva();
      expect(await verificar(id)).toMatchObject({ valida: true, objeto: { id, estado: 'SIN_INSTALAR', ubicacion: null } });
    });
  });

  describe('reubicación', () => {
    it('cambia el lugar, conserva la fecha de instalación y guarda el anterior', async () => {
      const id = await nueva();
      const instalada = (await instalar(id).expect(201)).body;

      const r = await reubicar(id).expect(201);

      expect(r.body).toMatchObject({ estado: 'ACTIVO', instalado_en: instalada.instalado_en });
      expect(r.body.ubicacion.coordinates).toEqual([ALLI.lng, ALLI.lat]);
      const lista = await movimientos(id);
      expect(lista.map((m: any) => m.tipo)).toEqual(['REUBICACION', 'INSTALACION']);
      expect(lista[0]).toMatchObject({
        usuario_id: 9, zona_anterior: 'z-centro', ubicacion_anterior: { coordinates: [AQUI.lng, AQUI.lat] },
        ubicacion: { coordinates: [ALLI.lng, ALLI.lat] },
      });
      expect(await e.eventosDe(id)).toHaveLength(2);
    });

    it('repetir el mismo envío no crea otro movimiento', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      const datos = cuerpo(id, { gps: ALLI });
      await reubicar(id, datos).expect(201);
      await reubicar(id, datos).expect(200);
      expect(await movimientos(id)).toHaveLength(2);
    });

    it('pide la misma precisión y firma', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      await reubicar(id, cuerpo(id, { gps: { ...ALLI, precision: 16 } })).expect(422);
      await reubicar(id, cuerpo(id, { firma: 'falsa' })).expect(403);
    });

    it('una sin instalar, fuera de servicio o retirada no se reubica', async () => {
      const id = await nueva();
      await reubicar(id).expect(409);
      await instalar(id).expect(201);
      await cambiar(id, { estado: 'INACTIVO' }).expect(200);
      await reubicar(id).expect(409);
      await cambiar(id, { estado: 'RETIRADO' }).expect(200);
      await reubicar(id).expect(409);
    });
  });

  describe('quién instaló cada una', () => {
    const instalaciones = (rol: string) => e.http().get('/api/objetos/instalaciones').set('Authorization', token(rol));

    it('dice quién, cuándo y dónde, y reubicarla no cambia al autor', async () => {
      const id = await nueva();
      const datos = cuerpo(id);
      await instalar(id, datos, 'TECNICO', '77').expect(201);
      await reubicar(id).expect(201);
      const lista = (await instalaciones('SUPERVISOR').expect(200)).body as { objeto_id: string }[];
      expect(lista.filter((i) => i.objeto_id === id)).toEqual([
        {
          objeto_id: id, usuario_id: 77, instalado_en: datos.capturado_en, zona_id: 'z-centro',
          ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] },
        },
      ]);
    });

    it('una sin instalar no aparece', async () => {
      const id = await nueva();
      const lista = (await instalaciones('ADMIN').expect(200)).body as { objeto_id: string }[];
      expect(lista.map((i) => i.objeto_id)).not.toContain(id);
    });

    it('solo para supervisión y administración', async () => {
      await instalaciones('TECNICO').expect(403);
      await instalaciones('CIUDADANO').expect(403);
      await e.http().get('/api/objetos/instalaciones').expect(401);
    });
  });

  describe('edición desde el panel', () => {
    it('la ubicación de una ovitrampa ya no se escribe a mano', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      await cambiar(id, { ubicacion: { type: 'Point', coordinates: [ALLI.lng, ALLI.lat] } }).expect(409);
      expect((await ver(id)).ubicacion.coordinates).toEqual([AQUI.lng, AQUI.lat]);
    });

    it('la de un punto crítico sí', async () => {
      const o = await e.http().post('/api/objetos').set('Authorization', token('ADMIN'))
        .send({ tipo: 'PUNTO_CRITICO', nombre: 'PC', ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] } }).expect(201);
      await cambiar(o.body.id, { ubicacion: { type: 'Point', coordinates: [ALLI.lng, ALLI.lat] } }).expect(200);
    });

    it.each([{ estado: 'ACTIVO' }, { estado: 'INACTIVO' }, { zona_id: 'z-centro' }])('una sin instalar no admite %p', async (datos) => {
      const id = await nueva();
      await cambiar(id, datos).expect(409);
      expect((await ver(id)).estado).toBe('SIN_INSTALAR');
    });

    it('SIN_INSTALAR no se puede pedir a mano', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      await cambiar(id, { estado: 'SIN_INSTALAR' }).expect(400);
      await e.http().post('/api/objetos').set('Authorization', token('ADMIN'))
        .send({ tipo: 'OVITRAMPA', nombre: 'X', estado: 'SIN_INSTALAR', ubicacion: { type: 'Point', coordinates: [AQUI.lng, AQUI.lat] } }).expect(400);
    });

    it('cambiar el nombre de una sin instalar no publica nada', async () => {
      const id = await nueva();
      expect((await cambiar(id, { nombre: 'OV-ESQUINA' }).expect(200)).body.nombre).toBe('OV-ESQUINA');
      expect(await e.eventosDe(id)).toHaveLength(0);
    });

    it('retirar una nunca instalada la invalida, sin evento', async () => {
      const id = await nueva();
      await cambiar(id, { estado: 'RETIRADO' }).expect(200);
      expect((await verificar(id)).valida).toBe(false);
      await instalar(id).expect(409);
      expect(await e.eventosDe(id)).toHaveLength(0);
      expect(await movimientos(id)).toMatchObject([{ tipo: 'RETIRO', usuario_id: 3, ubicacion_anterior: null, ubicacion: null }]);
    });

    it('retirar una instalada guarda dónde estaba', async () => {
      const id = await nueva();
      await instalar(id).expect(201);
      await cambiar(id, { estado: 'RETIRADO' }).expect(200);
      expect((await movimientos(id))[0]).toMatchObject({
        tipo: 'RETIRO', usuario_id: 3, zona_anterior: 'z-centro', ubicacion_anterior: { coordinates: [AQUI.lng, AQUI.lat] }, ubicacion: null,
      });
    });

    it('el historial de un objeto que no existe es 404', async () => {
      await e.http().get(`/api/objetos/${randomUUID()}/movimientos`).set('Authorization', token('ADMIN')).expect(404);
    });
  });

  it('las simuladas se reubican, se resiembran en su sitio y se borran con su historial', async () => {
    const eventos = e.app.get(EventosService);
    const { trampas } = await sembrarDemo(e.ds, e.firma, eventos);
    const [una, otra] = trampas.filter((t) => t.zona_id === CATALOGO[0].id);
    await reubicar(una.objeto_id, cuerpo(una.objeto_id, { gps: { lat: otra.lat, lng: otra.lng, precision: 5 } })).expect(201);
    expect((await ver(una.objeto_id)).ubicacion.coordinates).toEqual([otra.lng, otra.lat]);

    await sembrarDemo(e.ds, e.firma, eventos);
    expect((await ver(una.objeto_id)).ubicacion.coordinates).toEqual([una.lng, una.lat]);

    expect((await borrarDemo(e.ds, eventos)).objetos).toBe(trampas.length);
    const [{ n }] = await e.ds.query('SELECT count(*)::int AS n FROM movimiento_objeto WHERE objeto_id = $1', [una.objeto_id]);
    expect(n).toBe(0);
  });
});
