import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const require = createRequire(import.meta.url);
const cargar = (gateway) => {
  if (gateway) process.env.API_GATEWAY = gateway;
  else delete process.env.API_GATEWAY;
  delete require.cache[require.resolve('../proxy.conf.js')];
  return require('../proxy.conf.js');
};

test('todo /api va al gateway local', () => {
  const proxy = cargar();
  assert.deepEqual(Object.keys(proxy), ['/api']);
  assert.equal(proxy['/api'].target, 'http://127.0.0.1:8080');
});

test('API_GATEWAY cambia el destino', () => {
  assert.equal(cargar('http://host.docker.internal:8080')['/api'].target, 'http://host.docker.internal:8080');
});

test('las cookies no se reenvían', () => {
  let alPedir;
  cargar()['/api'].configure({ on: (_evento, manejar) => (alPedir = manejar) });
  const quitadas = [];
  alPedir({ removeHeader: (nombre) => quitadas.push(nombre) });
  assert.deepEqual(quitadas, ['cookie']);
});
