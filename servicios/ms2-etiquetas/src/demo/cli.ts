// Datos de demostración (SIMULADOS) de tag-service. Uso: node dist/demo/cli.js sembrar|borrar|estado|manifiesto
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { FirmaService } from '../etiquetas/firma.service';
import { EventosService } from '../eventos/eventos.service';
import { exigirPermiso } from './permiso';
import { borrarDemo, estadoDemo, manifiestoDe, sembrarDemo } from './siembra';

async function main(accion: string): Promise<void> {
  exigirPermiso(process.env);
  if (accion === 'manifiesto') {
    process.stdout.write(`${JSON.stringify(manifiestoDe())}\n`);
    return;
  }
  if (!['sembrar', 'borrar', 'estado'].includes(accion)) throw new Error('Acciones: sembrar, borrar, estado, manifiesto');
  // Solo errores (van a stderr): la salida estándar es el resultado que lee el script
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const ds = app.get<DataSource>(getDataSourceToken());
    const eventos = app.get(EventosService);
    const resultado =
      accion === 'sembrar'
        ? await sembrarDemo(ds, app.get(FirmaService), eventos)
        : accion === 'borrar'
          ? await borrarDemo(ds, eventos)
          : await estadoDemo(ds);
    process.stdout.write(`${JSON.stringify(resultado)}\n`);
  } finally {
    await app.close();
  }
}

main(process.argv[2]).catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
