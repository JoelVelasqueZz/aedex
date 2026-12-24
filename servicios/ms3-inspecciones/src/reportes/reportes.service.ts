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
import { ESTADOS_CERRADOS, EstadoReporte, MAXIMO_HISTORIAL, Reporte, UUID } from '../dominio';
import { AuditoriaService } from '../inspecciones/auditoria';
import { limpiarFoto } from '../inspecciones/limpiar-foto';
import { BaseDatos } from '../mongo/base-datos';
import { ParticipacionService } from '../participacion/participacion.service';
import { crearRedis } from '../redis';
import { mismoContenido, versionDe } from './contenido';
import { EdicionReporteDto, NuevoReporteDto } from './dto';
import { CADUCIDAD_S, CONSUMIR, DEVOLVER, claves } from './limite';

/** ~100 m: la ubicación exacta no se guarda en ningún sitio. */
const redondear = (grados: number) => Math.round(grados * 1000) / 1000;
const punto = ({ lat, lng }: { lat: number; lng: number }): Reporte['ubicacion'] => ({
  type: 'Point',
  coordinates: [redondear(lng), redondear(lat)],
});

/** Lo que su autor cambia con PUT; la auditoría anota solo estos nombres. */
const EDITABLES = ['tipo_criadero', 'ubicacion', 'canton', 'publicar_foto', 'ubicacion_aproximada'] as const;

/** Mientras no esté atendido, descartado o anulado. Uno sin revisión (los de antes) también entra. */
const ABIERTO = { 'revision.estado': { $nin: [...ESTADOS_CERRADOS] } };

const MENSAJE_CERRADO: Partial<Record<EstadoReporte, string>> = {
  ANULADO: 'Anulaste este reporte: ya no se puede cambiar',
};

const conflicto = (message: string, estado_actual: EstadoReporte) =>
  new ConflictException({ statusCode: 409, message, error: 'Conflict', estado_actual });

const cerrado = (reporte: Reporte) => {
  const estado = reporte.revision?.estado ?? 'RECIBIDO';
  return ESTADOS_CERRADOS.includes(estado)
    ? conflicto(MENSAJE_CERRADO[estado] ?? 'Este reporte ya fue revisado y no se puede cambiar', estado)
    : null;
};

const salida = (reporte: Reporte) => {
  const { _id, tipo_criadero, ubicacion, foto, simulado, creado_en, canton, publicar_foto, ubicacion_aproximada, revision } = reporte;
  return {
  id: _id,
  tipo_criadero,
  ubicacion: { lat: ubicacion.coordinates[1], lng: ubicacion.coordinates[0] },
  tiene_foto: !!foto,
  simulado,
  creado_en,
  // Los reportes anteriores a la revisión no tienen `revision`: están recibidos
  estado: revision?.estado ?? 'RECIBIDO',
  ...(revision?.motivo && { motivo: revision.motivo }),
  ...(revision && { actualizado_en: revision.actualizado_en }),
  ...(canton && { canton }),
  ...(publicar_foto !== undefined && { publicar_foto }),
  ...(ubicacion_aproximada && { ubicacion_aproximada: true }),
  version: versionDe(reporte),
  };
};

@Injectable()
export class ReportesService implements OnApplicationShutdown {
  private readonly fotos: GridFSBucket;
  private readonly redis: Redis;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Config,
    private readonly participacion: ParticipacionService,
    private readonly auditoria: AuditoriaService,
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
        ...(dto.canton && { canton: dto.canton }),
        ...(dto.publicar_foto !== undefined && { publicar_foto: dto.publicar_foto }),
        ...(dto.ubicacion_aproximada && { ubicacion_aproximada: true }),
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

  async detalle(id: string, usuarioId: string) {
    return salida(await this.propio(id, usuarioId));
  }

  async foto(id: string, usuarioId: string) {
    const { foto } = await this.propio(id, usuarioId);
    if (!foto) throw new NotFoundException('La foto no existe');
    return this.fotos.openDownloadStream(foto);
  }

  /**
   * Reemplaza lo editable de un reporte propio. No toca autor ni fecha, así que la participación
   * (HyperLogLog) no cambia, y no anota la hora de la edición: repetirlo deja el mismo documento.
   * Con `version`, una edición hecha sobre datos viejos recibe 409, salvo que pida exactamente lo
   * que ya está guardado (un reintento).
   */
  async reemplazar(id: string, dto: EdicionReporteDto, usuarioId: string): Promise<ReturnType<typeof salida>> {
    const previo = await this.propio(id, usuarioId);
    const yaCerrado = cerrado(previo);
    if (yaCerrado) throw yaCerrado;

    const { tipo_criadero, ubicacion, canton, publicar_foto, ubicacion_aproximada, version } = dto;
    const despues: Reporte = {
      ...previo,
      tipo_criadero,
      ubicacion: punto(ubicacion),
      ...(canton && { canton }),
      ...(publicar_foto !== undefined && { publicar_foto }),
      // Solo se guarda cuando es true: al corregir con GPS, la marca se quita
      ubicacion_aproximada: ubicacion_aproximada || undefined,
    };
    const campos = EDITABLES.filter((c) => JSON.stringify(previo[c]) !== JSON.stringify(despues[c]));
    if (version && version !== versionDe(previo) && campos.length) {
      throw conflicto('Este reporte cambió desde que lo abriste; revísalo de nuevo', previo.revision?.estado ?? 'RECIBIDO');
    }

    const reporte = await this.reportes.findOneAndUpdate(
      { _id: previo._id, usuario_id: usuarioId, ...ABIERTO, ...(version && mismoContenido(previo)) },
      {
        $set: {
          tipo_criadero,
          ubicacion: despues.ubicacion,
          ...(canton && { canton }),
          ...(publicar_foto !== undefined && { publicar_foto }),
          ...(ubicacion_aproximada && { ubicacion_aproximada: true }),
        },
        ...(!ubicacion_aproximada && { $unset: { ubicacion_aproximada: '' } }),
      },
      { returnDocument: 'after' },
    );
    // Cambió entre la lectura y la escritura: se vuelve a decidir con lo que hay ahora
    if (!reporte) return this.reemplazar(id, dto, usuarioId);
    if (campos.length) await this.auditoria.registrar({ accion: 'reporte.editado', detalle: { reporte_id: previo._id, campos } });
    if (reporte.revision?.estado !== 'POR_CORREGIR') return salida(reporte);

    // Quien reportó lo corrigió: vuelve a la bandeja como RECIBIDO
    const ahora = new Date();
    const devuelto = await this.reportes.findOneAndUpdate(
      { _id: previo._id, 'revision.estado': 'POR_CORREGIR' },
      {
        $set: { 'revision.estado': 'RECIBIDO', 'revision.revisor_id': null, 'revision.actualizado_en': ahora },
        $unset: { 'revision.motivo': '' as const },
        $push: { 'revision.historial': { $each: [{ estado: 'RECIBIDO' as const, revisor_id: null, en: ahora }], $slice: -MAXIMO_HISTORIAL } },
      },
      { returnDocument: 'after' },
    );
    return salida(devuelto ?? reporte);
  }

  /**
   * Anular no borra: el registro queda, deja de contar y pierde la foto. Es una sola escritura
   * filtrada por estado, así que si supervisión lo cierra a la vez, gana uno de los dos.
   */
  async anular(id: string, usuarioId: string) {
    const ahora = new Date();
    const previo = UUID.test(id)
      ? await this.reportes.findOneAndUpdate(
          { _id: id.toLowerCase(), usuario_id: usuarioId, ...ABIERTO },
          {
            $set: { 'revision.estado': 'ANULADO', 'revision.revisor_id': null, 'revision.actualizado_en': ahora },
            $unset: { 'revision.motivo': '' as const, foto: '' as const },
            $push: { 'revision.historial': { $each: [{ estado: 'ANULADO' as const, revisor_id: null, en: ahora }], $slice: -MAXIMO_HISTORIAL } },
          },
          { returnDocument: 'before' },
        )
      : null;
    const actual = await this.propio(id, usuarioId);
    if (!previo && actual.revision?.estado !== 'ANULADO') throw cerrado(actual)!;
    if (previo) {
      await this.auditoria.registrar({
        accion: 'reporte.anulado',
        detalle: { reporte_id: actual._id, de: previo.revision?.estado ?? 'RECIBIDO' },
      });
      this.participacion.borrado(actual.creado_en);
    }
    // También al repetir: por si la primera vez se cortó antes de borrar el archivo
    await this.borrarFotos(actual._id);
    return salida(actual);
  }

  /** Quita solo la foto, con las mismas reglas que editar. */
  async quitarFoto(id: string, usuarioId: string) {
    const previo = UUID.test(id)
      ? await this.reportes.findOneAndUpdate(
          { _id: id.toLowerCase(), usuario_id: usuarioId, ...ABIERTO },
          { $unset: { foto: '' } },
          { returnDocument: 'before' },
        )
      : null;
    const actual = await this.propio(id, usuarioId);
    if (!previo) throw cerrado(actual)!;
    if (previo.foto) {
      await this.auditoria.registrar({ accion: 'reporte.foto_quitada', detalle: { reporte_id: actual._id } });
    }
    await this.borrarFotos(actual._id);
    return salida(actual);
  }

  /** Uno ajeno responde igual que uno inexistente. */
  async borrar(id: string, usuarioId: string): Promise<void> {
    const borrado = UUID.test(id)
      ? await this.reportes.findOneAndDelete({ _id: id.toLowerCase(), usuario_id: usuarioId })
      : null;
    if (!borrado) throw new NotFoundException('El reporte no existe');
    this.participacion.borrado(borrado.creado_en);
    await this.borrarFotos(borrado._id);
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

  /** Uno ajeno responde igual que uno inexistente. */
  private async propio(id: string, usuarioId: string): Promise<Reporte> {
    const reporte = UUID.test(id) ? await this.reportes.findOne({ _id: id.toLowerCase(), usuario_id: usuarioId }) : null;
    if (!reporte) throw new NotFoundException('El reporte no existe');
    return reporte;
  }

  /** Por el id del reporte y no por `reporte.foto`: así no queda ningún archivo suelto. */
  private async borrarFotos(reporteId: string): Promise<void> {
    for await (const { _id } of this.fotos.find({ 'metadata.reporte_id': reporteId })) await this.fotos.delete(_id);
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
