import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule, configurarApp } from './app.module';
import { cargarConfig } from './config';

async function iniciar() {
  const app = await NestFactory.create(AppModule);
  configurarApp(app);
  await app.listen(cargarConfig().port);
}

void iniciar();
