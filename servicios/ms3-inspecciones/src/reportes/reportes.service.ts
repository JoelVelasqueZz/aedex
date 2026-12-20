import {
  BadRequestException, ConflictException, HttpException, HttpStatus, Inject, Injectable, NotFoundException,
  OnApplicationShutdown, ServiceUnavailableException, UnsupportedMediaTypeException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import Redis from 'ioredis';
import { GridFSBucket, ObjectId } from 'mongodb';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { CONFIG, Config } from '../config';
import { Reporte, UUID } from '../dominio';
import { limpiarFoto } from '../inspecciones/limpiar-foto';
import { BaseDatos } from '../mongo/base-datos';
import { ParticipacionService } from '../participacion/participacion.service';
import { crearRedis } from '../redis';
import { NuevoReporteDto, ReemplazoReporteDto } from './dto';
import { CADUCIDAD_S, CONSUMIR, DEVOLVER, claves } from './limite';

/** ~100 m: la ubicación exacta no se guarda en ningún sitio. */
const redondear = (grados: number) => Math.round(grados * 1000) / 1000;
const punto = ({ lat, lng }: { lat: number; lng: number }): Reporte['ubicacion'] => ({
  type: 'Point',
  coordinates: [redondear(lng), redondear(lat)],
});

const salida = ({ _id, tipo_criadero, ubicacion, foto, simulado, creado_en }: Reporte) => ({
  id: _id,
  tipo_criadero,
  ubicacion: { lat: ubicacion.coordinates[1], lng: ubicacion.coordinates[0] },
  tiene_foto: !!foto,
  simulado,
  creado_en,
});

@Injectable()
export class ReportesService implements OnApplicationShutdown {
  private readonly fotos: GridFSBucket;
  private readonly redis: Redis;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Config,
    private readonly participacion: ParticipacionService,
  ) {
    this.fotos = new GridFSBucket(bd.db, { bucketName: 'fotos_reportes' });
    this.redis = crearRedis(config, 'reportes');
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }

  private get reportes() {
    return this.bd.db.collection<Reporte>('reportes_ciudadanos');
  }

  /** `nueva: false` cuando es el reenvío de un reporte ya guardado. */
  async crear(crudo: unknown, foto: Buffer | undefined, usuarioId: string, ip: string) {
    const dto = await this.leer(crudo);
    const previo = await this.reportes.findOne({ _id: dto.id });
    if (previo) return this.repetido(previo, usuarioId);

    const cupo = claves(usuarioId, ip);
    await this.consumir(cupo); // antes de re-codificar: quien no tiene cupo no gasta CPU
    let fotoId: ObjectId | undefined;
    try {
      const limpia = foto && (await this.limpiar(foto));
      if (limpia) fotoId = await this.subir(limpia, dto.id);
      const reporte: Reporte = {
        _id: dto.id,
        usuario_id: usuarioId,
        tipo_criadero: dto.tipo_criadero,
        ubicacion: punto(dto.ubicacion),
        ...(fotoId && { foto: fotoId }),
        simulado: true, // mientras el sistema use datos de prueba
        creado_en: new Date(),
      };
      await this.reportes.insertOne(reporte);
      this.participacion.reporte(usuarioId, reporte.creado_en);
      return { nueva: true, reporte: salida(reporte) };
    } catch (e) {
      await this.redis.eval(DEVOLVER, 2, ...cupo).catch(() => undefined);
      if (fotoId) await this.fotos.delete(fotoId);
      // Otro envío del mismo id ganó la carrera
      if ((e as { code?: number }).code !== 11000) throw e;
      return this.repetido((await this.reportes.findOne({ _id: dto.id }))!, usuarioId);
    }
  }

  async mios(usuarioId: string) {
    const lista = await this.reportes.find({ usuario_id: usuarioId }).sort({ creado_en: -1 }).limit(100).toArray();
    return lista.map(salida);
  }

  /**
   * Reemplaza lo editable de un reporte propio; uno ajeno responde igual que uno inexistente.
   * No toca autor ni fecha, así que la participación (HyperLogLog) no cambia, y no anota la
   * hora de la edición: repetirlo deja el mismo documento.
   */
  async reemplazar(id: string, { tipo_criadero, ubicacion }: ReemplazoReporteDto, usuarioId: string) {
    const reporte = UUID.test(id)
      ? await this.reportes.findOneAndUpdate(
          { _id: id.toLowerCase(), usuario_id: usuarioId },
          { $set: { tipo_criadero, ubicacion: punto(ubicacion) } },
          { returnDocument: 'after' },
        )
      : null;
    if (!reporte) throw new NotFoundException('El reporte no existe');
    return salida(reporte);
  }

  /** Uno ajeno responde igual que uno inexistente. */
  async borrar(id: string, usuarioId: string): Promise<void> {
    const borrado = UUID.test(id)
      ? await this.reportes.findOneAndDelete({ _id: id.toLowerCase(), usuario_id: usuarioId })
      : null;
    if (!borrado) throw new NotFoundException('El reporte no existe');
    this.participacion.borrado(borrado.creado_en);
    if (borrado.foto) await this.fotos.delete(borrado.foto);
  }

  async borrarTodos(usuarioId: string) {
    let borrados = 0;
    // De uno en uno: un reporte solo desaparece junto con su foto
    for await (const { _id } of this.reportes.find({ usuario_id: usuarioId }, { projection: { _id: 1 } })) {
      await this.borrar(_id, usuarioId);
      borrados++;
    }
    return { borrados };
  }

  private async leer(crudo: unknown): Promise<NuevoReporteDto> {
    let plano: unknown;
    try {
      plano = JSON.parse(String(crudo));
    } catch {
      throw new BadRequestException('El campo datos debe ser un JSON');
    }
    if (typeof plano !== 'object' || plano === null || Array.isArray(plano)) {
      throw new BadRequestException('El campo datos debe ser un objeto JSON');
    }
    const dto = plainToInstance(NuevoReporteDto, plano);
    if ((await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).length) {
      throw new BadRequestException('Datos del reporte no válidos: id, tipo_criadero y ubicacion (lat, lng)');
    }
    dto.id = dto.id.toLowerCase();
    return dto;
  }

  private repetido(previo: Reporte, usuarioId: string) {
    if (previo.usuario_id !== usuarioId) throw new ConflictException('Ese id ya pertenece a otro reporte');
    return { nueva: false, reporte: salida(previo) };
  }

  private async consumir(cupo: [string, string]): Promise<void> {
    const { porUsuario, porIp } = this.config.reportes;
    let agotado: unknown;
    try {
      agotado = await this.redis.eval(CONSUMIR, 2, ...cupo, porUsuario, porIp, CADUCIDAD_S);
    } catch {
      // Sin contador no hay límite: mejor rechazar y que la app reintente
      throw new ServiceUnavailableException('No se pueden recibir reportes ahora; inténtalo más tarde');
    }
    if (agotado !== 0) {
      throw new HttpException('Se alcanzó el límite de reportes de hoy', HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async limpiar(bytes: Buffer): Promise<Buffer> {
    try {
      return await limpiarFoto(bytes);
    } catch {
      throw new UnsupportedMediaTypeException('La foto debe ser una imagen JPEG, PNG o WebP');
    }
  }

  private async subir(bytes: Buffer, reporteId: string): Promise<ObjectId> {
    const destino = this.fotos.openUploadStream(`${reporteId}.jpeg`, {
      metadata: { reporte_id: reporteId, contentType: 'image/jpeg' },
    });
    await pipeline(Readable.from([bytes]), destino);
    return destino.id;
  }
}
