export const environment = {
  production: true,
  // Con `adb reverse` (ver README.md) localhost en el teléfono es la PC
  nativo: { auth: 'http://localhost:8081', tag: 'http://localhost:8082', inspeccion: 'http://localhost:8083', datos: 'http://localhost:8086' },
  // Gateway, solo para leer GET /api/config (core/simulado.ts)
  configNativo: 'http://localhost:8080',
};
