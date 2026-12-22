import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { enTransaccion, filas } from '../db';
import { FirmaService } from '../etiquetas/firma.service';
import { CrearLoteDto } from './lotes.dto';

const COLUMNAS = `l.id, l.cantidad, l.nota, l.creado_por::float8 AS creado_por, l.creado_en,
  (SELECT count(*)::int FROM objeto_campo o WHERE o.lote_qr_id = l.id AND o.estado = 'SIN_INSTALAR') AS sin_instalar`;

@Injectable()
export class LotesService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly firma: FirmaService,
  ) {}

  /**
   * Crea las ovitrampas sin ubicación y sus etiquetas QR. No publica eventos: los demás
   * servicios solo conocen una trampa cuando se instala.
   */
  crear(dto: CrearLoteDto, usuarioId: string) {
    return enTransaccion(this.ds, async (q) => {
      // Si otra petición con el mismo id está en curso, espera a que termine
      const [nuevo] = await filas(
        q,
        'INSERT INTO lote_qr (id, cantidad, nota, creado_por) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO NOTHING RETURNING id',
        [dto.id, dto.cantidad, dto.nota ?? null, usuarioId],
      );
      if (nuevo) await this.crearTrampas(q, dto.id, dto.cantidad);
      const lote = await this.conTrampas(q, dto.id);
      if (lote.cantidad !== dto.cantidad) {
        throw new ConflictException(`Ese lote ya existe con ${lote.cantidad} etiquetas`);
      }
      return { nuevo: !!nuevo, lote };
    });
  }

  listar() {
    return enTransaccion(this.ds, (q) => filas(q, `SELECT ${COLUMNAS} FROM lote_qr l ORDER BY l.creado_en DESC`));
  }

  private async crearTrampas(q: QueryRunner, loteId: string, cantidad: number): Promise<void> {
    const creadas = await filas<{ id: string }>(
      q,
      `INSERT INTO objeto_campo (tipo, nombre, estado, lote_qr_id)
       SELECT 'OVITRAMPA', 'OV-' || lpad(n::text, greatest(4, length(n::text)), '0'), 'SIN_INSTALAR', $1
         FROM (SELECT nextval('ovitrampa_codigo_seq') AS n FROM generate_series(1, $2::int)) s
       RETURNING id`,
      [loteId, cantidad],
    );
    const ids = creadas.map((t) => t.id);
    await filas(
      q,
      `INSERT INTO etiqueta (objeto_id, canal, firma) SELECT id, 'QR', firma FROM unnest($1::uuid[], $2::text[]) AS t (id, firma)`,
      [ids, ids.map((id) => this.firma.firmar(id))],
    );
  }

  private async conTrampas(q: QueryRunner, id: string): Promise<Record<string, any>> {
    const [lote] = await filas(q, `SELECT ${COLUMNAS} FROM lote_qr l WHERE l.id = $1`, [id]);
    const trampas = await filas(
      q,
      'SELECT id, nombre, estado FROM objeto_campo WHERE lote_qr_id = $1 ORDER BY length(nombre), nombre',
      [id],
    );
    return { ...lote, trampas };
  }
}
