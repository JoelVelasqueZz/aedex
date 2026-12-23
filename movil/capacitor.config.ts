import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'ec.vectortrack.campo',
  appName: 'AEDEX',
  webDir: 'www',
  // Las respuestas de los plugins (el GPS trae la ubicación exacta) no van a logcat.
  // Para depurar un APK, cambiar a 'debug' sin llevarlo al repositorio.
  loggingBehavior: 'none',
  // Detrás de la web mientras carga: el mismo color que splash_fondo y que --arranque (theme/tokens.css)
  backgroundColor: '#08233a',
  plugins: {
    // En Android las peticiones salen por la capa nativa: no hay CORS
    CapacitorHttp: { enabled: true },
  },
};

export default config;
