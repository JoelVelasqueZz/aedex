/** Datos simulados del modo demostración. No existen en ningún servidor. */
import { Trampa } from '../trampas';

/** Con este prefijo se reconoce una trampa simulada: sus inspecciones no salen del teléfono. */
export const PREFIJO_DEMO = 'de300000-0000-4000-8000-';
export const CENTRO_DEMO = { lat: -3.2581, lng: -79.9554 };

export const ZONAS_DEMO = [
  { id: 'demo-centro', nombre: 'Machala Centro' },
  { id: 'demo-providencia', nombre: 'La Providencia' },
  { id: 'demo-puerto', nombre: 'Puerto Bolívar' },
];

/** Cuatro por zona, desde unos pocos metros hasta unos cientos. */
export const TRAMPAS_DEMO: Trampa[] = Array.from({ length: 12 }, (_, i) => {
  const n = String(i + 1).padStart(2, '0');
  return {
    objeto_id: `${PREFIJO_DEMO}0000000000${n}`,
    nombre: `OV-D${n}`,
    tipo: i % 5 === 4 ? 'PUNTO_CRITICO' : 'OVITRAMPA',
    estado: 'ACTIVO',
    zona_id: ZONAS_DEMO[Math.floor(i / 4)].id,
    ubicacion: { type: 'Point', coordinates: [CENTRO_DEMO.lng + 0.0001 + i * 0.0004, CENTRO_DEMO.lat + i * 0.0003] },
  };
});

/** El servidor simulado la rechaza, para poder enseñar ese caso. */
export const TRAMPA_QUE_RECHAZA = TRAMPAS_DEMO[3].objeto_id;

export const esDemo = (objetoId: string) => objetoId.startsWith(PREFIJO_DEMO);
