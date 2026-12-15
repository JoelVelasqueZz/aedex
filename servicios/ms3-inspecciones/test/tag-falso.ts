import { Server, createServer } from 'node:http';
import { AddressInfo } from 'node:net';

export const FIRMA_BUENA = 'firma-buena';

/** Imita POST /api/etiquetas/verificar de tag-service. */
export async function tagFalso() {
  const estado = { caido: false, ultimaAutorizacion: '' };
  const server: Server = createServer((req, res) => {
    let cuerpo = '';
    req.on('data', (d) => (cuerpo += d));
    req.on('end', () => {
      estado.ultimaAutorizacion = req.headers.authorization ?? '';
      if (estado.caido || req.url !== '/api/etiquetas/verificar') {
        res.writeHead(500).end();
        return;
      }
      const valida = JSON.parse(cuerpo).firma === FIRMA_BUENA;
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ valida }));
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address() as AddressInfo;
  return {
    estado,
    url: `http://127.0.0.1:${port}`,
    cerrar: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}
