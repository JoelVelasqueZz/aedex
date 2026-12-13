export const environment = {
  production: true,
  // Con `adb reverse` (ver README.md) localhost en el teléfono es la PC
  nativo: { auth: 'http://localhost:8081', inspeccion: 'http://localhost:8083' },
};
