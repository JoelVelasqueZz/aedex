// El proxy de desarrollo no debe reenviar las cookies de localhost a los servicios:
// el navegador las comparte entre todos los puertos y Tomcat rechaza con 400
// las cabeceras de más de 8 KB.
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { after, before, test } from 'node:test';
import { createServer } from 'vite';

const config = createRequire(import.meta.url)('./proxy.conf.js');

let servicio;
let vite;
let base;

before(async () => {
  // Servicio falso con el mismo límite de cabeceras que Tomcat
  servicio = http.createServer({ maxHeaderSize: 8192 }, (req, res) => res.end(JSON.stringify(req.headers)));
  await new Promise((listo) => servicio.listen(0, '127.0.0.1', listo));
  const target = `http://127.0.0.1:${servicio.address().port}`;
  const proxy = Object.fromEntries(Object.entries(config).map(([ruta, o]) => [ruta, { ...o, target }]));
  vite = await createServer({ configFile: false, logLevel: 'silent', server: { host: '127.0.0.1', port: 0, proxy } });
  await vite.listen();
  base = `http://127.0.0.1:${vite.httpServer.address().port}`;
});

after(async () => {
  await vite.close();
  servicio.close();
});

for (const ruta of Object.keys(config)) {
  test(`${ruta}: pasa aunque localhost tenga cookies grandes`, async () => {
    const r = await fetch(base + ruta, {
      headers: { cookie: `sesion=${'x'.repeat(9000)}`, authorization: 'Bearer abc' },
    });
    assert.equal(r.status, 200);
    const recibidas = await r.json();
    assert.equal(recibidas.cookie, undefined);
    assert.equal(recibidas.authorization, 'Bearer abc');
  });
}

test('API_GATEWAY manda todo /api al gateway; sin ella, cada servicio en su puerto', () => {
  const require = createRequire(import.meta.url);
  const cargar = (gateway) => {
    delete require.cache[require.resolve('./proxy.conf.js')];
    if (gateway) process.env.API_GATEWAY = gateway;
    else delete process.env.API_GATEWAY;
    return require('./proxy.conf.js');
  };
  const destinos = (c) => Object.fromEntries(Object.entries(c).map(([ruta, o]) => [ruta, o.target]));

  assert.deepEqual(Object.keys(cargar('http://localhost:8080')), ['/api']);
  assert.equal(cargar('http://localhost:8080')['/api'].target, 'http://localhost:8080');
  assert.deepEqual(destinos(cargar()), {
    '/api/auth': 'http://localhost:8081',
    '/api/inspecciones': 'http://localhost:8083',
    '/api/trampas': 'http://localhost:8083',
    '/api/zonas': 'http://localhost:8082',
    '/api/datos': 'http://localhost:8086',
    '/api/config': 'http://localhost:8080',
  });
});
