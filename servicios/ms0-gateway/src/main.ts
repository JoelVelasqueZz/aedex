import 'reflect-metadata';
import { crearApp } from './app';
import { cargarConfig } from './config';

async function iniciar() {
  const app = await crearApp();
  await app.listen(cargarConfig().port);
}

void iniciar();
