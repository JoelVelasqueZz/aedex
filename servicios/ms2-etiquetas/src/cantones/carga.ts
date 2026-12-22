import { DataSource } from 'typeorm';
import { enTransaccion, filas } from '../db';
import { EventosService } from '../eventos/eventos.service';
import { CANTONES } from './limites';

/**
 * Crea o pone al día las 14 zonas cantonales, que sirven de respaldo donde no hay una zona más
 * pequeña. Se puede repetir: solo escribe lo que haya cambiado, pero publica siempre las 14, así
 * quien copia las zonas se recupera si perdió algún evento.
 */
export async function cargarCantones(ds: DataSource, eventos: EventosService) {
  const { zonas, creadas, actualizadas } = await enTransaccion(ds, async (q) => {
    let creadas = 0;
    let actualizadas = 0;
    for (const c of CANTONES) {
      const [escrita] = await filas<{ nueva: boolean }>(
        q,
        `INSERT INTO zona (id, nombre, parroquia, geom)
         VALUES ($1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326))
         ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre, parroquia = excluded.parroquia,
                geom = excluded.geom, actualizado_en = now()
          WHERE (zona.nombre, zona.parroquia) IS DISTINCT FROM (excluded.nombre, excluded.parroquia)
             OR NOT ST_OrderingEquals(zona.geom, excluded.geom)
         RETURNING xmax = 0 AS nueva`,
        [c.id, `Cantón ${c.canton}`, c.canton, JSON.stringify({ type: 'Polygon', coordinates: [c.anillo] })],
      );
      if (escrita?.nueva) creadas++;
      else if (escrita) actualizadas++;
    }
    const zonas = await filas(
      q,
      `SELECT id, nombre, parroquia, ST_AsGeoJSON(geom)::json AS geom, actualizado_en
         FROM zona WHERE id = ANY($1::text[]) ORDER BY id`,
      [CANTONES.map((c) => c.id)],
    );
    return { zonas, creadas, actualizadas };
  });
  for (const z of zonas) await eventos.zonaActualizada(z);
  return { creadas, actualizadas, sin_cambios: CANTONES.length - creadas - actualizadas };
}
