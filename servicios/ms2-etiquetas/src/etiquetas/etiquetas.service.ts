import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import * as QRCode from 'qrcode';
import { DataSource } from 'typeorm';
import { CONFIG, Config } from '../config';
import { enTransaccion, esDuplicado, filas } from '../db';
import { COLUMNAS_OBJETO } from '../objetos/objetos.service';
import { FirmaService } from './firma.service';
import { ActualizarEtiquetaDto, VerificarDto } from './etiquetas.dto';

const COLUMNAS = 'id, objeto_id, canal, uid_fisico, firma, bloqueada, activa, creado_en';

@Injectable()
export class EtiquetasService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly firma: FirmaService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Nueva etiqueta del objeto; la anterior del mismo canal queda inactiva. */
  async crear(objetoId: string, canal: string) {
    const etiqueta = await enTransaccion(this.ds, async (q) => {
      const [objeto] = await filas(q, 'SELECT estado FROM objeto_campo WHERE id = $1 FOR UPDATE', [objetoId]);
      if (!objeto) throw new NotFoundException('El objeto no existe');
      if (objeto.estado === 'RETIRADO') throw new ConflictException('El objeto está retirado');
      await filas(q, 'UPDATE etiqueta SET activa = false WHERE objeto_id = $1 AND canal = $2 AND activa', [
        objetoId,
        canal,
      ]);
      const [e] = await filas(
        q,
        `INSERT INTO etiqueta (objeto_id, canal, firma) VALUES ($1, $2, $3) RETURNING ${COLUMNAS}`,
        [objetoId, canal, this.firma.firmar(objetoId)],
      );
      return e;
    });
    const respuesta = this.respuesta(etiqueta);
    return { ...respuesta, qr_png_base64: (await this.png(respuesta.url)).toString('base64') };
  }

  async qr(id: string): Promise<Buffer> {
    const [e] = await enTransaccion(this.ds, (q) => filas(q, 'SELECT objeto_id FROM etiqueta WHERE id = $1', [id]));
    if (!e) throw new NotFoundException('La etiqueta no existe');
    return this.png(this.firma.url(e.objeto_id));
  }

  async actualizar(id: string, dto: ActualizarEtiquetaDto) {
    const etiqueta = await enTransaccion(this.ds, async (q) => {
      const [actual] = await filas(q, `SELECT ${COLUMNAS} FROM etiqueta WHERE id = $1 FOR UPDATE`, [id]);
      if (!actual) throw new NotFoundException('La etiqueta no existe');
      if (actual.bloqueada && dto.bloqueada === false) {
        throw new ConflictException('Una etiqueta bloqueada en solo lectura no se puede desbloquear');
      }
      if (dto.activa === true && !actual.activa) {
        await filas(q, 'UPDATE etiqueta SET activa = false WHERE objeto_id = $1 AND canal = $2 AND activa', [
          actual.objeto_id,
          actual.canal,
        ]);
      }
      try {
        const [e] = await filas(
          q,
          `UPDATE etiqueta SET uid_fisico = COALESCE($2, uid_fisico), bloqueada = COALESCE($3, bloqueada),
                  activa = COALESCE($4, activa)
            WHERE id = $1 RETURNING ${COLUMNAS}`,
          [id, dto.uid_fisico ?? null, dto.bloqueada ?? null, dto.activa ?? null],
        );
        return e;
      } catch (err) {
        if (esDuplicado(err)) throw new ConflictException('Ese uid_fisico ya está asignado a otra etiqueta');
        throw err;
      }
    });
    return this.respuesta(etiqueta);
  }

  /**
   * Válida si la firma corresponde, el objeto no está retirado y tiene una etiqueta activa.
   * El límite de precisión va siempre: la app lo guarda para instalar sin señal.
   */
  async verificar(dto: VerificarDto) {
    return { ...(await this.comprobar(dto)), precision_max_m: this.config.precisionMaxM };
  }

  private async comprobar(dto: VerificarDto) {
    if (!this.firma.verificar(dto.objeto_id, dto.firma)) return { valida: false, objeto: null };
    const [o] = await enTransaccion(this.ds, (q) =>
      filas(
        q,
        `SELECT ${COLUMNAS_OBJETO},
                EXISTS (SELECT 1 FROM etiqueta e WHERE e.objeto_id = objeto_campo.id AND e.activa) AS con_etiqueta
           FROM objeto_campo WHERE id = $1`,
        [dto.objeto_id],
      ),
    );
    if (!o || o.estado === 'RETIRADO' || !o.con_etiqueta) return { valida: false, objeto: null };
    const { con_etiqueta, ...objeto } = o;
    return { valida: true, objeto };
  }

  private respuesta(e: Record<string, any>) {
    return {
      etiqueta_id: e.id,
      objeto_id: e.objeto_id,
      canal: e.canal,
      url: this.firma.url(e.objeto_id),
      firma: e.firma,
      uid_fisico: e.uid_fisico,
      bloqueada: e.bloqueada,
      activa: e.activa,
      creado_en: e.creado_en,
    };
  }

  private png(url: string): Promise<Buffer> {
    return QRCode.toBuffer(url, { type: 'png', errorCorrectionLevel: 'M', margin: 2, width: 320 });
  }
}
