// `ng build` usa environment.prod.ts en la configuración de producción.
export const environment = {
  production: false,
  // Solo la usa la app instalada (Android): en el navegador las rutas son
  // relativas y las resuelve el proxy de proxy.conf.js. Ver README.md.
  nativo: { auth: 'http://localhost:8081', tag: 'http://localhost:8082', inspeccion: 'http://localhost:8083', datos: 'http://localhost:8086' },
  // Gateway, solo para leer GET /api/config (core/simulado.ts)
  configNativo: 'http://localhost:8080',
};
