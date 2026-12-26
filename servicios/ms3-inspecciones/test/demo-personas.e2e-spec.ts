import { INestApplication } from '@nestjs/common';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { cargarConfig } from '../src/config';
import { CIUDADANOS, PERSONAS, SUPERVISORES, TECNICOS, enJornada, instalacionesDe } from '../src/demo/calendario';
import { azarDe } from '../src/demo/generador';
import { RespuestaPronostico, semanasDemo } from '../src/demo/pronostico';
import { sembrarDemo } from '../src/demo/sembrar';
import { VerificadorEtiquetas } from '../src/inspecciones/verificador';
import { BaseDatos } from '../src/mongo/base-datos';
import { crearRedis } from '../src/redis';
import { TrampasService } from '../src/trampas/trampas';
import { Entorno, bearer, crearEntorno } from './entorno';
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
const personas = Object.fromEntries(PERSONAS.map((clave, i) => [clave, 101 + i]));
const idsDe = (claves: readonly string[]) => claves.map((c) => personas[c]);

describe('siembra con las cuentas inventadas (e2e)', () => {
  let entorno: Entorno;
  let app: INestApplication;
  let tag: Awaited<ReturnType<typeof tagFalso>>;
  let bd: BaseDatos;
  let fotos: string;
  let redis: ReturnType<typeof crearRedis>;
  const base = manifiestoDePrueba();
  const instalada = new Map(instalacionesDe(base, semanasDemo(AHORA), azarDe()).map((i) => [i.objeto_id, i.en]));
  const manifiesto = { ...base, trampas: base.trampas.map((t) => ({ ...t, instalada_en: new Date(instalada.get(t.objeto_id)!).toISOString() })) };

  const col = (nombre: string) => entorno.db.collection<any>(nombre);
  const sembrar = (cuentas: Record<string, number>) => {
    const config = { ...cargarConfig(), tagServiceUrl: tag.url };
    return sembrarDemo(
      { bd, redis, config, trampas: new TrampasService(bd), verificador: new VerificadorEtiquetas(config) },
      {
        manifiesto, autorizacion: bearer('TECNICO', '4'), tecnico: 4, ahora: AHORA, carpetaFotos: fotos,
        pronostico: async () => pronostico, personas: cuentas,
      },
    );
  };

  beforeAll(async () => {
    entorno = await crearEntorno();
    tag = await tagFalso();
    app = await entorno.iniciar({ TAG_SERVICE_URL: tag.url });
    bd = await BaseDatos.conectar(cargarConfig());
    redis = crearRedis(cargarConfig(), 'demo-personas');
    fotos = mkdtempSync(join(tmpdir(), 'fotos-personas-'));
    const imagen = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#888' } }).jpeg().toBuffer();
    for (const t of ['llanta', 'tanque', 'recipiente', 'maceta', 'botella', 'canaleta']) {
      for (const n of [1, 2, 3]) writeFileSync(join(fotos, `${t}-${n}.jpeg`), imagen);
    }
    for (const n of [1, 2, 3, 4]) writeFileSync(join(fotos, `ovitrampa-${n}.jpeg`), imagen);
  });
  afterAll(async () => {
    redis?.disconnect();
    await bd?.onApplicationShutdown();
    await entorno?.cerrar();
    await tag?.cerrar();
    if (fotos) rmSync(fotos, { recursive: true, force: true });
  });

  it('visitas, reportes y revisiones son de cuentas que existen, en horario y después de instalar', async () => {
    const r = await sembrar(personas);
    const visitas = await col('inspecciones').find().toArray();
    expect(visitas).toHaveLength(r.inspecciones);
    expect(visitas.every((v) => idsDe(TECNICOS).includes(v.tecnico_id))).toBe(true);
    expect(visitas.every((v) => enJornada(v.timestamp))).toBe(true);
    expect(visitas.every((v) => v.timestamp >= new Date(manifiesto.trampas.find((t) => t.objeto_id === v.objeto_id)!.instalada_en))).toBe(true);

    const reportes = await col('reportes_ciudadanos').find().toArray();
    expect(reportes).toHaveLength(125);
    expect(reportes.filter((x) => x.foto)).toHaveLength(50);
    expect(reportes.every((x) => idsDe(CIUDADANOS).map(String).includes(x.usuario_id))).toBe(true);
    // Quien revisa es una de las dos cuentas de supervisión: en ningún campo queda la clave inventada
    expect(JSON.stringify([visitas, reportes])).not.toMatch(/sim-(ciudadano|tecnico|supervision)/);
    const revisados = reportes.filter((x) => x.revision);
    expect(revisados.length).toBeGreaterThan(0);
    expect(revisados.every((x) => idsDe(SUPERVISORES).some((id) => JSON.stringify(x.revision).includes(String(id))))).toBe(true);
  });

  it('si falta una foto o una cuenta se detiene sin borrar nada', async () => {
    const conteos = () => Promise.all(['inspecciones', 'reportes_ciudadanos', 'trampas', 'fs.files'].map((c) => col(c).countDocuments()));
    const antes = await conteos();
    const { [CIUDADANOS[6]]: _, ...incompletas } = personas;
    await expect(sembrar(incompletas)).rejects.toThrow('sim-ciudadano-07');
    rmSync(join(fotos, 'ovitrampa-4.jpeg'));
    await expect(sembrar(personas)).rejects.toThrow('ovitrampa: hay 3 de 4');
    expect(await conteos()).toEqual(antes);
  });
});
