// Siembra la base del geolab (datos SIMULADOS). Uso: node dist/geolab/sembrar.js
import { MongoClient } from 'mongodb';
import { cargarConfig } from '../config';
import { sembrarGeolab } from './semilla';

async function main(): Promise<void> {
  const { mongo } = cargarConfig();
  const cliente = await new MongoClient(mongo.uri).connect();
  try {
    const conteos = await sembrarGeolab(cliente.db(mongo.geolab));
    console.log(`Sembrado (datos SIMULADOS) en ${mongo.geolab}: ${JSON.stringify(conteos)}`);
  } finally {
    await cliente.close();
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
