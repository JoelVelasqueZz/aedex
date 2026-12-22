// Carga las 14 zonas cantonales de respaldo. Uso: node dist/cantones/cli.js
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { getDataSourceToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { AppModule } from '../app.module';
import { EventosService } from '../eventos/eventos.service';
import { cargarCantones } from './carga';

async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  try {
    const r = await cargarCantones(app.get<DataSource>(getDataSourceToken()), app.get(EventosService));
    process.stdout.write(`${JSON.stringify(r)}\n`);
  } finally {
    await app.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
