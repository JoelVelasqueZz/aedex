/**
 * Datos de demostración (SIMULADOS) de inspection-service. Lo usa scripts/datos-demo.ps1:
 *   sembrar     entrada estándar: {"manifiesto":…,"token":…,"fecha_fin":…,"entradas":…,"personas":…}
 *   entradas    {"fecha_fin":…}: pronóstico y lluvia reales de esas semanas
 *   simular     {"manifiesto":…,"fecha_fin":…,"entradas":…}: qué saldría, sin escribir
 *   calendario  {"manifiesto":…,"fecha_fin":…}: cuándo se instala cada ovitrampa y se crea cada cuenta
 *   previa      qué borraría volver a sembrar
 *   verificar   comprueba que los números coinciden en todas las pantallas
 *   borrar | estado
 */
import 'reflect-metadata';
import { JwtService } from '@nestjs/jwt';
import { text } from 'node:stream/consumers';
import { Config, cargarConfig } from '../config';
import { VerificadorEtiquetas } from '../inspecciones/verificador';
import { BaseDatos } from '../mongo/base-datos';
import { crearRedis } from '../redis';
import { TrampasService } from '../trampas/trampas';
import { altasDe, instalacionesDe } from './calendario';
import { Entradas, armarEntradas, corteDe, pedirClima } from './entradas';
import { Manifiesto, azarDe } from './generador';
import { pedirPronostico, semanasDemo } from './pronostico';
import { borrarDemo, estadoDemo, sembrarDemo } from './sembrar';
import { simularDemo } from './simular';
import { esperarEventos, porApi, previaDemo, verificarDemo } from './verificar';

interface Entrada {
  manifiesto: Manifiesto;
  token: string;
  fecha_fin?: string;
  entradas?: Entradas;
  personas?: Record<string, number>;
}

const CON_ENTRADA = ['sembrar', 'entradas', 'simular', 'calendario'];
const ACCIONES = [...CON_ENTRADA, 'previa', 'verificar', 'borrar', 'estado'];

async function ejecutar(accion: string, config: Config, entrada: Entrada | null) {
  const { fecha, ahora } = corteDe(entrada?.fecha_fin, new Date());
  if (accion === 'entradas') {
    const pronostico = await pedirPronostico(process.env.ML_SERVICE_URL || 'http://ml-service:3000', config.jwtSecret);
    const clima = await pedirClima(process.env.DATOS_SERVICE_URL || 'http://datos-service:3000', config.jwtSecret, ahora);
    return armarEntradas(fecha, ahora, pronostico, clima);
  }
  if (accion === 'calendario') {
    const [semanas, azar] = [semanasDemo(ahora), azarDe()];
    return { instalaciones: instalacionesDe(entrada!.manifiesto, semanas, azar), altas: altasDe(semanas, azar) };
  }
  if (accion === 'simular') {
    if (!entrada?.entradas) throw new Error('Faltan las entradas');
    return simularDemo({ manifiesto: entrada.manifiesto, entradas: entrada.entradas, ahora, tecnico: 0 });
  }

  const bd = await BaseDatos.conectar(config);
  const redis = crearRedis(config, 'datos-demo');
  const deps = { bd, redis, config, trampas: new TrampasService(bd), verificador: new VerificadorEtiquetas(config) };
  try {
    if (accion === 'previa') return await previaDemo(bd, porApi(config.jwtSecret));
    if (accion === 'verificar') {
      await esperarEventos(bd, redis);
      return await verificarDemo(bd, porApi(config.jwtSecret));
    }
    if (accion === 'borrar') return await borrarDemo(deps);
    if (accion === 'estado') return await estadoDemo(bd);
    const tecnico = Number((await new JwtService({ secret: config.jwtSecret }).verifyAsync(entrada!.token)).sub);
    return await sembrarDemo(deps, {
      manifiesto: entrada!.manifiesto,
      autorizacion: `Bearer ${entrada!.token}`,
      tecnico,
      ahora,
      carpetaFotos: process.env.DEMO_FOTOS || '/tmp/fotos-demo',
      pronostico: () => pedirPronostico(process.env.ML_SERVICE_URL || 'http://ml-service:3000', config.jwtSecret),
      entradas: entrada!.entradas,
      personas: entrada!.personas,
    });
  } finally {
    await redis.quit().catch(() => undefined);
    await bd.onApplicationShutdown();
  }
}

async function main(accion: string): Promise<void> {
  if (process.env.DATOS_DEMO !== 'si') {
    throw new Error('Los datos de demostración se gestionan con scripts/datos-demo.ps1');
  }
  if (!ACCIONES.includes(accion)) throw new Error(`Acciones: ${ACCIONES.join(', ')}`);
  const entrada = CON_ENTRADA.includes(accion) ? (JSON.parse((await text(process.stdin)).replace(/^\uFEFF/, '')) as Entrada) : null;
  process.stdout.write(`${JSON.stringify(await ejecutar(accion, cargarConfig(), entrada))}\n`);
}

main(process.argv[2]).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
