import Redis from 'ioredis';

export const UBICACION = { type: 'Point', coordinates: [-79.9554, -3.2581] };

/** Publica en eventos:tags con los mismos campos que tag-service. */
export function publicarTag(redis: Redis, objetoId: string, extra: Record<string, string> = {}) {
  const campos = {
    evento: 'tag.registered',
    objeto_id: objetoId,
    zona_id: 'z-centro',
    tipo: 'OVITRAMPA',
    estado: 'ACTIVO',
    nombre: 'OV-prueba',
    ubicacion: JSON.stringify(UBICACION),
    timestamp: '2026-10-01T10:00:00.000Z',
    ...extra,
  };
  return redis.xadd('eventos:tags', '*', ...Object.entries(campos).flat());
}
