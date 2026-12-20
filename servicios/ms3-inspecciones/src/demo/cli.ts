/**
 * Datos de demostración (SIMULADOS) de inspection-service. Lo usa scripts/datos-demo.ps1:
 *   node dist/demo/cli.js sembrar   (por la entrada estándar: {"manifiesto":…,"token":…})
 *   node dist/demo/cli.js borrar | estado
 */
import 'reflect-metadata';
import { JwtService } from '@nestjs/jwt';
import { text } from 'node:stream/consumers';
import { cargarConfig } from '../config';
import { VerificadorEtiquetas } from '../inspecciones/verificador';
import { BaseDatos } from '../mongo/base-datos';
import { crearRedis } from '../redis';
import { TrampasService } from '../trampas/trampas';
import { Manifiesto } from './generador';
import { pedirPronostico } from './pronostico';
import { borrarDemo, estadoDemo, sembrarDemo } from './sembrar';

async function main(accion: string): Promise<void> {
  if (process.env.DATOS_DEMO !== 'si') {
    throw new Error('Los datos de demostración se gestionan con scripts/datos-demo.ps1');
  }
  if (!['sembrar', 'borrar', 'estado'].includes(accion)) throw new Error('Acciones: sembrar, borrar, estado');
  const config = cargarConfig();
  const entrada = accion === 'sembrar' ? (JSON.parse((await text(process.stdin)).replace(/^\uFEFF/, '')) as { manifiesto: Manifiesto; token: string }) : null;
  const tecnico = entrada && Number((await new JwtService({ secret: config.jwtSecret }).verifyAsync(entrada.token)).sub);

  const bd = await BaseDatos.conectar(config);
  const redis = crearRedis(config, 'datos-demo');
  const deps = { bd, redis, config, trampas: new TrampasService(bd), verificador: new VerificadorEtiquetas(config) };
  try {
    const resultado = entrada
      ? await sembrarDemo(deps, {
          manifiesto: entrada.manifiesto,
          autorizacion: `Bearer ${entrada.token}`,
          tecnico: tecnico!,
          ahora: new Date(),
          carpetaFotos: process.env.DEMO_FOTOS || '/tmp/fotos-demo',
          pronostico: () => pedirPronostico(process.env.ML_SERVICE_URL || 'http://ml-service:3000', config.jwtSecret),
        })
      : accion === 'borrar'
        ? await borrarDemo(deps)
        : await estadoDemo(bd);
    process.stdout.write(`${JSON.stringify(resultado)}\n`);
  } finally {
    await redis.quit().catch(() => undefined);
    await bd.onApplicationShutdown();
  }
}

main(process.argv[2]).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
