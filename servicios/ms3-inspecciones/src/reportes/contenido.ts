import { createHash } from 'node:crypto';
import { Filter } from 'mongodb';
import { Reporte } from '../dominio';

/** La forma de una `version`, para validar la que envía la app. */
export const VERSION = /^[0-9a-f]{16}$/;

/**
 * Huella de lo que su autor puede cambiar. No se guarda: se calcula al responder, así que los
 * reportes anteriores también la tienen y el estado de revisión no la altera.
 */
export const versionDe = ({ tipo_criadero, ubicacion, canton, publicar_foto, ubicacion_aproximada, foto }: Reporte): string =>
  createHash('sha256')
    .update(JSON.stringify([
      tipo_criadero, ubicacion.coordinates, canton ?? null, publicar_foto ?? null, !!ubicacion_aproximada,
      foto?.toHexString() ?? null,
    ]))
    .digest('hex')
    .slice(0, 16);

/**
 * «El contenido sigue como estaba», para el filtro de una escritura: así la comprobación de la
 * versión es atómica. En MongoDB, `null` también casa con el campo ausente.
 */
export const mismoContenido = (r: Reporte) =>
  ({
    tipo_criadero: r.tipo_criadero,
    'ubicacion.coordinates': r.ubicacion.coordinates,
    canton: r.canton ?? null,
    publicar_foto: r.publicar_foto ?? null,
    ubicacion_aproximada: r.ubicacion_aproximada ?? null,
    foto: r.foto ?? null,
  }) as unknown as Filter<Reporte>;
