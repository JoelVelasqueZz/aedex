import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';
import { CONFIG, Config, PRECISION_POR_DEFECTO_M } from '../config';
import { enTransaccion, esDuplicado, filas } from '../db';
import { FirmaService } from '../etiquetas/firma.service';
import { EventosService } from '../eventos/eventos.service';
import { aTexto } from '../geo';
import { COLUMNAS_OBJETO } from '../objetos/objetos.service';
import { PUNTO, zonaDe } from '../objetos/zona-de';
import { EscaneoDto } from './instalacion.dto';
import { guardarMovimiento } from './movimientos';

type Accion = 'INSTALACION' | 'REUBICACION';

const TOLERANCIA_FUTURO_MS = 5 * 60_000;
const ID_REPETIDO = 'Ese identificador ya se usó en otro movimiento';

const metros = (m: number) => `${String(Math.ceil(Number((m * 10).toFixed(6))) / 10).replace('.', ',')} m`;
const fecha = (d: Date) => d.toLocaleDateString('es-EC', { timeZone: 'America/Guayaquil' });

/** Fija la ubicación oficial de una ovitrampa con el GPS de quien escanea su QR en el sitio. */
@Injectable()
export class InstalacionService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly eventos: EventosService,
    private readonly firma: FirmaService,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    if (config.precisionMaxM > PRECISION_POR_DEFECTO_M) {
      new Logger(InstalacionService.name).warn(
        `INSTALACION_PRECISION_MAX_M=${config.precisionMaxM}: se aceptan ubicaciones menos precisas que lo previsto ` +
          `(${PRECISION_POR_DEFECTO_M} m). Úsalo solo en demostraciones.`,
      );
    }
  }

  async mover(accion: Accion, objetoId: string, dto: EscaneoDto, usuarioId: string) {
    if (!this.firma.verificar(objetoId, dto.firma)) throw this.etiquetaNoValida();

    let r: { nuevo: boolean; objeto: Record<string, any> };
    try {
      r = await enTransaccion(this.ds, (q) => this.enSuTurno(q, accion, objetoId, dto, usuarioId));
    } catch (e) {
      // Dos trampas distintas con el mismo id a la vez
      if (esDuplicado(e)) throw new ConflictException(ID_REPETIDO);
      throw e;
    }
    // También al repetir: si Redis falló la primera vez, el reintento lo arregla
    await this.eventos.objetoRegistrado(r.objeto);
    return r;
  }

  private async enSuTurno(q: QueryRunner, accion: Accion, objetoId: string, dto: EscaneoDto, usuarioId: string) {
    // El bloqueo pone en fila los escaneos simultáneos de la misma trampa
    const [actual] = await filas(
      q,
      `SELECT ${COLUMNAS_OBJETO},
              EXISTS (SELECT 1 FROM etiqueta e WHERE e.objeto_id = objeto_campo.id AND e.activa) AS con_etiqueta
         FROM objeto_campo WHERE id = $1 FOR UPDATE`,
      [objetoId],
    );
    // 409 y no 404: la cola del teléfono reintenta los 404 sin fin
    if (!actual) throw new ConflictException('La ovitrampa no existe');
    const { con_etiqueta, ...objeto } = actual;

    const [previo] = await filas(q, 'SELECT objeto_id, tipo, usuario_id FROM movimiento_objeto WHERE id = $1', [dto.id]);
    if (previo) {
      const esElMismo =
        previo.objeto_id === objeto.id && previo.tipo === accion && String(previo.usuario_id) === usuarioId;
      if (!esElMismo) throw new ConflictException(ID_REPETIDO);
      return { nuevo: false, objeto };
    }

    this.comprobarEstado(accion, objeto);
    if (!con_etiqueta) throw this.etiquetaNoValida();
    this.comprobarHora(dto.capturado_en);
    this.comprobarPrecision(dto.gps.precision);

    const punto = aTexto({ type: 'Point', coordinates: [dto.gps.lng, dto.gps.lat] });
    const zona = await zonaDe(q, punto);
    if (!zona) throw new UnprocessableEntityException('La ubicación no cae en ninguna zona registrada');

    await guardarMovimiento(q, {
      id: dto.id,
      objeto_id: objeto.id,
      tipo: accion,
      ubicacion_anterior: objeto.ubicacion && JSON.stringify(objeto.ubicacion),
      zona_anterior: objeto.zona_id,
      ubicacion: punto,
      zona_id: zona,
      precision_m: dto.gps.precision,
      usuario_id: usuarioId,
      capturado_en: dto.capturado_en,
      capturado_offline: dto.capturado_offline,
    });
    const [movido] = await filas(
      q,
      `UPDATE objeto_campo SET estado = 'ACTIVO', zona_id = $2, ubicacion = ${PUNTO(3)}, actualizado_en = now(),
              instalado_en = CASE WHEN $4::boolean THEN $5::timestamptz ELSE instalado_en END
        WHERE id = $1 RETURNING ${COLUMNAS_OBJETO}`,
      [objeto.id, zona, punto, accion === 'INSTALACION', dto.capturado_en],
    );
    return { nuevo: true, objeto: movido };
  }

  /** Quién instaló cada ovitrampa, cuándo y dónde quedó ese día. Las registradas con coordenadas no están. */
  async instaladas() {
    return enTransaccion(this.ds, (q) =>
      filas(
        q,
        `SELECT objeto_id, usuario_id::float8 AS usuario_id, capturado_en AS instalado_en, zona_id,
                ST_AsGeoJSON(ubicacion)::json AS ubicacion
           FROM movimiento_objeto WHERE tipo = 'INSTALACION' ORDER BY capturado_en DESC`,
      ),
    );
  }

  /** Del más nuevo al más antiguo. */
  async historial(objetoId: string) {
    return enTransaccion(this.ds, async (q) => {
      const [objeto] = await filas(q, 'SELECT 1 FROM objeto_campo WHERE id = $1', [objetoId]);
      if (!objeto) throw new NotFoundException('El objeto no existe');
      return filas(
        q,
        `SELECT id, tipo, ST_AsGeoJSON(ubicacion_anterior)::json AS ubicacion_anterior, zona_anterior,
                ST_AsGeoJSON(ubicacion)::json AS ubicacion, zona_id, precision_m, usuario_id::float8 AS usuario_id,
                capturado_en, registrado_en, capturado_offline
           FROM movimiento_objeto WHERE objeto_id = $1 ORDER BY registrado_en DESC`,
        [objetoId],
      );
    });
  }

  private etiquetaNoValida() {
    return new ForbiddenException('La etiqueta no es válida');
  }

  private comprobarEstado(accion: Accion, o: Record<string, any>): void {
    if (o.tipo !== 'OVITRAMPA') throw new ConflictException('La etiqueta no es de una ovitrampa');
    if (o.estado === 'RETIRADO') throw new ConflictException('La ovitrampa está retirada');
    if (accion === 'INSTALACION' && o.estado !== 'SIN_INSTALAR') {
      throw new ConflictException(
        o.instalado_en ? `Ya está instalada desde el ${fecha(o.instalado_en)}` : 'Ya está instalada: se registró con coordenadas',
      );
    }
    if (accion === 'REUBICACION' && o.estado === 'SIN_INSTALAR') {
      throw new ConflictException('La ovitrampa aún no está instalada');
    }
    if (accion === 'REUBICACION' && o.estado === 'INACTIVO') {
      throw new ConflictException('La ovitrampa está fuera de servicio');
    }
  }

  private comprobarHora(iso: string): void {
    const hora = Date.parse(iso);
    const ahora = Date.now();
    if (hora > ahora + TOLERANCIA_FUTURO_MS) {
      throw new UnprocessableEntityException('La hora del escaneo está en el futuro');
    }
    if (hora < ahora - this.config.maxDiasOffline * 86_400_000) {
      throw new UnprocessableEntityException(`El escaneo tiene más de ${this.config.maxDiasOffline} días`);
    }
  }

  private comprobarPrecision(precision: number): void {
    const maximo = this.config.precisionMaxM;
    if (precision <= maximo) return;
    throw new UnprocessableEntityException({
      statusCode: 422,
      error: 'Unprocessable Entity',
      message: `La ubicación tiene una precisión de ${metros(precision)} y se necesitan ${metros(maximo)} o menos`,
      precision_m: precision,
      precision_max_m: maximo,
    });
  }
}
