import { version } from '../../../package.json';

/** La de package.json: se cambia ahí y se ve en Más → Avanzado → Diagnóstico. */
export const VERSION_APP = version;

/** De dónde salen los datos que muestra la app (detalle y licencias en docs/fase5/FUENTES.md). */
export const FUENTES: readonly { nombre: string; aporta: string }[] = [
  { nombre: 'Ministerio de Salud Pública del Ecuador', aporta: 'Casos de dengue por provincia y cantón, por semana' },
  { nombre: 'OpenDengue', aporta: 'Casos semanales históricos' },
  { nombre: 'Open-Meteo', aporta: 'Lluvia, temperatura y humedad' },
  { nombre: 'NOAA, Climate Prediction Center', aporta: 'Índice de El Niño (ONI)' },
  { nombre: 'Copernicus DEM (DLR, Airbus, ESA)', aporta: 'Relieve de El Oro, en la bienvenida y la entrada' },
  { nombre: 'INEC', aporta: 'Población, para calcular tasas' },
];

/** Bibliotecas de código abierto que van dentro de la app, con su licencia. */
export const LICENCIAS: readonly { nombre: string; licencia: string }[] = [
  { nombre: 'Angular', licencia: 'MIT' },
  { nombre: 'Ionic Framework e Ionicons', licencia: 'MIT' },
  { nombre: 'Capacitor y sus plugins oficiales', licencia: 'MIT' },
  { nombre: 'Capawesome Google Sign-In', licencia: 'MIT' },
  { nombre: 'Capacitor ML Kit Barcode Scanning', licencia: 'Apache 2.0' },
  { nombre: 'Google ML Kit (lector de códigos en Android)', licencia: 'Términos de ML Kit, sin costo' },
  { nombre: 'ZXing (lector de QR en el navegador)', licencia: 'Apache 2.0 y MIT' },
  { nombre: 'Geologica e Instrument Sans (tipografías)', licencia: 'SIL Open Font License 1.1' },
  { nombre: 'Leaflet (mapa)', licencia: 'BSD 2-Clause' },
  { nombre: 'Datos del mapa © OpenStreetMap', licencia: 'ODbL' },
  { nombre: 'RxJS', licencia: 'Apache 2.0' },
  { nombre: 'idb', licencia: 'ISC' },
  { nombre: 'tslib', licencia: '0BSD' },
];
