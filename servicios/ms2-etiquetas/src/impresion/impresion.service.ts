import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { enTransaccion, filas } from '../db';
import { FirmaService } from '../etiquetas/firma.service';
import { hojaQr } from './hoja';

export interface Pdf {
  nombre: string;
  contenido: Buffer;
}

interface Trampa {
  id: string;
  nombre: string;
}

const CON_QR = `estado <> 'RETIRADO' AND EXISTS
  (SELECT 1 FROM etiqueta e WHERE e.objeto_id = objeto_campo.id AND e.canal = 'QR' AND e.activa)`;

@Injectable()
export class ImpresionService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly firma: FirmaService,
  ) {}

  /** Todas las del lote que aún sirven, instaladas o no: también vale para reponer las estropeadas. */
  async lote(id: string): Promise<Pdf> {
    const { lote, trampas } = await enTransaccion(this.ds, async (q) => {
      const [lote] = await filas(
        q,
        `SELECT nota, to_char(creado_en AT TIME ZONE 'America/Guayaquil', 'DD/MM/YYYY') AS fecha FROM lote_qr WHERE id = $1`,
        [id],
      );
      if (!lote) throw new NotFoundException('El lote no existe');
      const trampas = await filas<Trampa>(
        q,
        `SELECT id, nombre FROM objeto_campo WHERE lote_qr_id = $1 AND ${CON_QR} ORDER BY length(nombre), nombre`,
        [id],
      );
      return { lote, trampas };
    });
    if (!trampas.length) throw new ConflictException('El lote no tiene etiquetas que imprimir');
    const corto = id.slice(0, 8).toLowerCase();
    const pie = [lote.nota, `Lote ${corto}`, lote.fecha].filter(Boolean).join(' · ');
    return { nombre: `aedex-qr-lote-${corto}.pdf`, contenido: await this.hoja(trampas, pie) };
  }

  /** El QR depende solo del id: la etiqueta nueva es igual que la que sustituye. */
  async una(id: string): Promise<Pdf> {
    const [o] = await enTransaccion(this.ds, (q) =>
      filas<Trampa & { imprimible: boolean }>(q, `SELECT id, nombre, ${CON_QR} AS imprimible FROM objeto_campo WHERE id = $1`, [id]),
    );
    if (!o) throw new NotFoundException('El objeto no existe');
    if (!o.imprimible) throw new ConflictException('Está retirado o no tiene una etiqueta QR activa');
    const nombre = o.nombre.replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || o.id;
    return { nombre: `aedex-qr-${nombre}.pdf`, contenido: await this.hoja([o], 'Reimpresión') };
  }

  private hoja(trampas: Trampa[], pie: string): Promise<Buffer> {
    return hojaQr(trampas.map((t) => ({ nombre: t.nombre, url: this.firma.url(t.id) })), pie);
  }
}
