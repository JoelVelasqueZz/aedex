import { createHash } from 'node:crypto';
import { DataSource, QueryRunner } from 'typeorm';
import { enTransaccion, filas } from '../db';
import { FirmaService } from '../etiquetas/firma.service';
import { EventosService } from '../eventos/eventos.service';
import { COLUMNAS_OBJETO } from '../objetos/objetos.service';
import { CATALOGO, LOTE, ZonaDemo } from './catalogo';

/** Lo que necesita inspection-service para generar las lecturas. Las firmas no se guardan en ningún archivo. */
export interface Manifiesto {
  lote: string;
  zonas: { id: string; canton: string; nombre: string; geom: { type: 'Polygon'; coordinates: [number, number][][] } }[];
  trampas: {
    objeto_id: string;
    nombre: string;
    firma: string;
    zona_id: string;
    lng: number;
    lat: number;
    actualizado_en: string;
    instalada_en?: string;
  }[];
}

/** Quién instaló cada ovitrampa y cuándo. Lo calcula inspection-service para que cuadre con las visitas. */
export interface InstalacionDemo {
  objeto_id: string;
  usuario_id: number;
  en: string;
  precision: number;
}

/** UUID estable por zona y lugar: sembrar dos veces actualiza las mismas filas. */
export function idDeTrampa(zonaId: string, osm: string): string {
  const h = createHash('sha256').update(`${LOTE}:${zonaId}:${osm}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const nombreDeTrampa = (zona: ZonaDemo, i: number) =>
  `SIM-${zona.id.slice(4).toUpperCase()}-${String(i + 1).padStart(2, '0')}`;

/** El catálogo sin tocar la base ni firmar nada: sirve para simular, no para sembrar. */
export const manifiestoDe = (catalogo: ZonaDemo[] = CATALOGO): Manifiesto => ({
  lote: LOTE,
  zonas: catalogo.map((z) => ({ id: z.id, canton: z.canton, nombre: z.nombre, geom: { type: 'Polygon', coordinates: [z.anillo] } })),
  trampas: catalogo.flatMap((z) => z.puntos.map((p, i) => ({
    objeto_id: idDeTrampa(z.id, p.osm), nombre: nombreDeTrampa(z, i), firma: '', zona_id: z.id,
    lng: p.coordenadas[0], lat: p.coordenadas[1], actualizado_en: new Date(0).toISOString(),
  }))),
});

export async function sembrarDemo(
  ds: DataSource,
  firma: FirmaService,
  eventos: EventosService,
  catalogo: ZonaDemo[] = CATALOGO,
  instalaciones: InstalacionDemo[] = [],
): Promise<Manifiesto> {
  const ids = catalogo.flatMap((z) => z.puntos.map((p) => idDeTrampa(z.id, p.osm)));
  const instalacionDe = new Map(instalaciones.map((i) => [i.objeto_id, i]));
  const sinInstalar = instalaciones.length ? ids.filter((id) => !instalacionDe.has(id)) : [];
  if (sinInstalar.length) throw new Error(`Falta la instalación de ${sinInstalar.length} ovitrampas`);
  const { zonas, objetos } = await enTransaccion(ds, async (q) => {
    const zonas: Record<string, any>[] = [];
    const objetos: Record<string, any>[] = [];
    for (const z of catalogo) {
      const geom = JSON.stringify({ type: 'Polygon', coordinates: [z.anillo] });
      const [zona] = await filas(
        q,
        `INSERT INTO zona (id, nombre, parroquia, geom, lote)
         VALUES ($1, $2, $3, ST_SetSRID(ST_GeomFromGeoJSON($4), 4326), $5)
         ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre, parroquia = excluded.parroquia,
                geom = excluded.geom, actualizado_en = now()
          WHERE zona.lote = excluded.lote
         RETURNING id, nombre, parroquia, ST_AsGeoJSON(geom)::json AS geom, actualizado_en`,
        [z.id, z.nombre, z.canton, geom, LOTE],
      );
      if (!zona) throw new Error(`La zona ${z.id} ya existe y no es del lote de demostración`);
      zonas.push(zona);

      for (const [i, p] of z.puntos.entries()) {
        const id = idDeTrampa(z.id, p.osm);
        const [objeto] = await filas(
          q,
          `INSERT INTO objeto_campo (id, tipo, nombre, zona_id, ubicacion, estado, lote)
           VALUES ($1, 'OVITRAMPA', $2, $3, ST_SetSRID(ST_MakePoint($4, $5), 4326), 'ACTIVO', $6)
           ON CONFLICT (id) DO UPDATE SET nombre = excluded.nombre, zona_id = excluded.zona_id,
                  ubicacion = excluded.ubicacion, estado = 'ACTIVO', actualizado_en = now()
            WHERE objeto_campo.lote = excluded.lote
           RETURNING ${COLUMNAS_OBJETO}`,
          [id, nombreDeTrampa(z, i), z.id, p.coordenadas[0], p.coordenadas[1], LOTE],
        );
        if (!objeto) throw new Error(`El objeto ${id} ya existe y no es del lote de demostración`);
        const instalacion = instalacionDe.get(id);
        if (instalacion) await instalar(q, objeto, instalacion);
        objetos.push(objeto);
        await filas(
          q,
          `INSERT INTO etiqueta (objeto_id, canal, firma)
           SELECT $1::uuid, 'QR', $2 WHERE NOT EXISTS
             (SELECT 1 FROM etiqueta WHERE objeto_id = $1::uuid AND canal = 'QR' AND activa)`,
          [id, firma.firmar(id)],
        );
      }
    }
    // Lo que estaba en el lote y ya no está en el catálogo
    const sobran = 'lote = $1 AND NOT (id = ANY($2::uuid[]))';
    await filas(q, `DELETE FROM etiqueta WHERE objeto_id IN (SELECT id FROM objeto_campo WHERE ${sobran})`, [LOTE, ids]);
    await filas(q, `DELETE FROM objeto_campo WHERE ${sobran}`, [LOTE, ids]);
    await filas(
      q,
      `DELETE FROM zona z WHERE lote = $1 AND NOT (id = ANY($2::text[]))
          AND NOT EXISTS (SELECT 1 FROM objeto_campo o WHERE o.zona_id = z.id)`,
      [LOTE, catalogo.map((z) => z.id)],
    );
    return { zonas, objetos };
  });

  for (const z of zonas) await eventos.zonaActualizada({ ...z, lote: LOTE });
  for (const o of objetos) await eventos.objetoRegistrado({ ...o, lote: LOTE });

  return {
    lote: LOTE,
    zonas: zonas.map((z) => ({ id: z.id, canton: z.parroquia, nombre: z.nombre, geom: z.geom })),
    trampas: objetos.map((o) => ({
      objeto_id: o.id,
      nombre: o.nombre,
      firma: firma.firmar(o.id),
      zona_id: o.zona_id,
      lng: o.ubicacion.coordinates[0],
      lat: o.ubicacion.coordinates[1],
      actualizado_en: new Date(o.actualizado_en).toISOString(),
      ...(o.instalado_en && { instalada_en: new Date(o.instalado_en).toISOString() }),
    })),
  };
}

/** Su historial vuelve a empezar: una instalación en la fecha dada, como la que registra la app. */
async function instalar(q: QueryRunner, objeto: Record<string, any>, { usuario_id, en, precision }: InstalacionDemo) {
  await filas(q, 'DELETE FROM movimiento_objeto WHERE objeto_id = $1', [objeto.id]);
  await filas(
    q,
    `INSERT INTO movimiento_objeto (objeto_id, tipo, ubicacion, zona_id, precision_m, usuario_id, capturado_en, registrado_en)
     SELECT id, 'INSTALACION', ubicacion, zona_id, $2, $3, $4, $4 FROM objeto_campo WHERE id = $1`,
    [objeto.id, precision, usuario_id, en],
  );
  const [{ instalado_en }] = await filas(
    q,
    'UPDATE objeto_campo SET instalado_en = $2, creado_en = LEAST(creado_en, $2) WHERE id = $1 RETURNING instalado_en',
    [objeto.id, en],
  );
  objeto.instalado_en = instalado_en;
}

/**
 * Borra solo lo que lleva el lote. Una zona del lote con objetos creados a mano se conserva,
 * porque esos objetos no son de demostración.
 */
export async function borrarDemo(ds: DataSource, eventos: EventosService) {
  const resultado = await enTransaccion(ds, async (q) => {
    const etiquetas = await filas(
      q,
      'DELETE FROM etiqueta WHERE objeto_id IN (SELECT id FROM objeto_campo WHERE lote = $1) RETURNING id',
      [LOTE],
    );
    const objetos = await filas(q, 'DELETE FROM objeto_campo WHERE lote = $1 RETURNING id', [LOTE]);
    const zonas = await filas(
      q,
      `DELETE FROM zona z WHERE lote = $1 AND NOT EXISTS (SELECT 1 FROM objeto_campo o WHERE o.zona_id = z.id)
       RETURNING id`,
      [LOTE],
    );
    const conservadas = await filas<{ id: string }>(q, 'SELECT id FROM zona WHERE lote = $1 ORDER BY id', [LOTE]);
    return {
      zonas: zonas.length,
      objetos: objetos.length,
      etiquetas: etiquetas.length,
      conservadas: conservadas.map((z) => z.id),
    };
  });
  await eventos.demoBorrado(LOTE);
  return resultado;
}

export async function estadoDemo(ds: DataSource) {
  const [r] = await enTransaccion(ds, (q) =>
    filas(
      q,
      `SELECT (SELECT count(*)::int FROM zona WHERE lote = $1) AS zonas,
              (SELECT count(*)::int FROM objeto_campo WHERE lote = $1) AS objetos,
              (SELECT count(*)::int FROM objeto_campo o JOIN zona z ON z.id = o.zona_id
                WHERE z.lote = $1 AND o.lote IS DISTINCT FROM $1) AS "ajenasEnZonasDelLote"`,
      [LOTE],
    ),
  );
  return r as { zonas: number; objetos: number; ajenasEnZonasDelLote: number };
}
