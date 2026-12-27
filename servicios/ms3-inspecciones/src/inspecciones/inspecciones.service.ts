import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, Inject, Injectable, NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate, ValidationError } from 'class-validator';
import { GridFSBucket, ObjectId } from 'mongodb';
import { Readable } from 'node:stream';
import { buffer } from 'node:stream/consumers';
import { pipeline } from 'node:stream/promises';
import { Usuario } from '../auth/jwt-roles.guard';
import { CONFIG, Config } from '../config';
import { Inspeccion, UUID } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { ParroquiasService } from '../parroquias/parroquias.service';
import { CoberturaService } from '../trampas/cobertura.service';
import { TrampasService } from '../trampas/trampas';
import { AuditoriaService } from './auditoria';
import { FiltrosInspeccionDto, NuevaInspeccionDto } from './dto';
import { limpiarFoto, miniatura } from './limpiar-foto';
import { inicios } from './periodos';
import { tipoImagen } from './tipo-imagen';
import { VerificadorEtiquetas } from './verificador';

const TOLERANCIA_FUTURO_MS = 5 * 60_000;
const FOTO_NO_VALIDA = 'La foto debe ser JPEG, PNG o WebP y su contenido coincidir con el tipo declarado';

export interface Foto {
  buffer: Buffer;
  mimetype: string;
}

export const salida = ({ _id, lote, ...resto }: Inspeccion) => ({ id: _id, ...resto });

@Injectable()
export class InspeccionesService {
  private readonly fotos: GridFSBucket;

  constructor(
    private readonly bd: BaseDatos,
    private readonly trampas: TrampasService,
    private readonly verificador: VerificadorEtiquetas,
    private readonly auditoria: AuditoriaService,
    private readonly cobertura: CoberturaService,
    @Inject(CONFIG) private readonly config: Config,
    private readonly parroquias: ParroquiasService,
  ) {
    this.fotos = new GridFSBucket(bd.db, { bucketName: 'fs' });
  }

  private get inspecciones() {
    return this.bd.db.collection<Inspeccion>('inspecciones');
  }

  /** `nueva: false` cuando es el reenvío de una inspección ya guardada. */
  async registrar(crudo: unknown, fotos: Foto[], usuario: Usuario, autorizacion: string) {
    const tecnico = Number(usuario.sub);
    let dto: NuevaInspeccionDto | undefined;
    try {
      dto = await this.leer(crudo);
      const previa = await this.inspecciones.findOne({ _id: dto.id });
      if (previa) return this.repetida(previa, tecnico);
      return await this.guardar(dto, fotos, tecnico, autorizacion);
    } catch (e) {
      if (e instanceof HttpException) {
        await this.auditoria.registrar({
          accion: 'inspeccion.rechazada',
          usuario_id: tecnico,
          inspeccion_id: dto?.id,
          detalle: { status: e.getStatus(), motivo: e.message, objeto_id: dto?.objeto_id },
        });
      }
      throw e;
    }
  }

  private async leer(crudo: unknown): Promise<NuevaInspeccionDto> {
    let plano: unknown;
    try {
      plano = JSON.parse(String(crudo));
    } catch {
      throw new BadRequestException('El campo datos debe ser un JSON');
    }
    if (typeof plano !== 'object' || plano === null || Array.isArray(plano)) {
      throw new BadRequestException('El campo datos debe ser un objeto JSON');
    }
    const dto = plainToInstance(NuevaInspeccionDto, plano);
    const errores = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
    if (errores.length) throw new BadRequestException(mensajes(errores));
    dto.id = dto.id.toLowerCase();
    dto.objeto_id = dto.objeto_id.toLowerCase();
    return dto;
  }

  private repetida(previa: Inspeccion, tecnico: number) {
    if (previa.tecnico_id !== tecnico) throw new ConflictException('Ese id ya pertenece a otra inspección');
    return { nueva: false, inspeccion: salida(previa) };
  }

  private async guardar(dto: NuevaInspeccionDto, fotos: Foto[], tecnico: number, autorizacion: string) {
    fotos.forEach((foto) => this.comprobarFoto(foto)); // todas antes de subir ninguna
    const timestamp = this.comprobarHora(dto.timestamp);

    const manual = dto.canal === 'MANUAL';
    if (!manual && !dto.firma) throw new BadRequestException('Falta la firma de la etiqueta');

    const trampa = await this.trampas.buscar(dto.objeto_id);
    if (!trampa) throw new ConflictException('La trampa no está registrada en este servicio');
    if (trampa.estado !== 'ACTIVO') throw new ConflictException(`La trampa está en estado ${trampa.estado}`);

    if (!manual && !(await this.verificador.esValida(dto.objeto_id, dto.firma!, autorizacion))) {
      throw new ForbiddenException('La firma de la etiqueta no es válida');
    }

    const { lat, lng, precision } = dto.gps;
    const distancia = await this.trampas.distancia(dto.objeto_id, lng, lat);
    if (distancia > this.config.geocercaMetros) {
      throw new UnprocessableEntityException(
        `Fuera de la geocerca: a ${Math.round(distancia)} m de la trampa (máximo ${this.config.geocercaMetros} m)`,
      );
    }

    // Se guardan sin metadatos (EXIF, GPS). Antes de subir ninguna, por si alguna está dañada
    const limpias: Buffer[] = [];
    for (const foto of fotos) limpias.push(await this.limpiar(foto.buffer));

    const fotoIds: ObjectId[] = [];
    const borrarFotos = () => Promise.all(fotoIds.map((id) => this.fotos.delete(id)));
    const { estado, huevos, observaciones } = dto.formulario;
    const doc: Inspeccion = {
      _id: dto.id,
      objeto_id: dto.objeto_id,
      tipo: trampa.tipo,
      zona_id: trampa.zona_id,
      tecnico_id: tecnico,
      canal: dto.canal,
      timestamp,
      gps: { type: 'Point', coordinates: [lng, lat] },
      validacion: {
        firma_ok: !manual,
        manual,
        en_geocerca: true,
        distancia_m: Math.round(distancia * 10) / 10,
        ...(precision !== undefined && { precision_gps_m: precision }),
      },
      formulario: { estado, huevos, ...(observaciones && { observaciones }) },
      fotos: fotoIds, // se llena abajo, antes de insertar
      sincronizado: false,
      capturada_offline: dto.capturada_offline ?? false,
      recibido_en: new Date(),
    };

    try {
      for (const foto of limpias) fotoIds.push(await this.subir(foto, dto.id));
      await this.inspecciones.insertOne(doc);
    } catch (e) {
      await borrarFotos();
      // Otro envío del mismo id ganó la carrera
      if ((e as { code?: number }).code !== 11000) throw e;
      return this.repetida((await this.inspecciones.findOne({ _id: dto.id }))!, tecnico);
    }
    this.cobertura.visita(doc);
    await this.auditoria.registrar({ accion: 'inspeccion.creada', usuario_id: tecnico, inspeccion_id: doc._id });
    return { nueva: true, inspeccion: salida(doc) };
  }

  private comprobarFoto(foto: Foto): void {
    const tipo = tipoImagen(foto.buffer);
    if (!tipo || tipo !== foto.mimetype) {
      throw new BadRequestException(FOTO_NO_VALIDA);
    }
  }

  private async limpiar(bytes: Buffer): Promise<Buffer> {
    try {
      return await limpiarFoto(bytes);
    } catch {
      throw new BadRequestException(FOTO_NO_VALIDA);
    }
  }

  private comprobarHora(iso: string): Date {
    const hora = new Date(iso);
    const ahora = Date.now();
    if (hora.getTime() > ahora + TOLERANCIA_FUTURO_MS) {
      throw new UnprocessableEntityException('La hora de la inspección está en el futuro');
    }
    if (hora.getTime() < ahora - this.config.maxDiasOffline * 86_400_000) {
      throw new UnprocessableEntityException(`La inspección tiene más de ${this.config.maxDiasOffline} días`);
    }
    return hora;
  }

  private async subir(bytes: Buffer, inspeccionId: string): Promise<ObjectId> {
    const destino = this.fotos.openUploadStream(`${inspeccionId}.jpeg`, {
      metadata: { inspeccion_id: inspeccionId, contentType: 'image/jpeg' },
    });
    await pipeline(Readable.from([bytes]), destino);
    return destino.id;
  }

  /** `total` cuenta todo lo que cumple el filtro, no solo la página devuelta. */
  async listar({ objeto_id, con_foto, zona_id, tipo, parroquia, desde, hasta, pagina = 1, tamano = 100 }: FiltrosInspeccionDto, tecnico?: number) {
    const filtro = {
      ...(tecnico !== undefined && { tecnico_id: tecnico }),
      ...(objeto_id && { objeto_id: objeto_id.toLowerCase() }),
      ...(con_foto && { 'fotos.0': { $exists: true } }),
      ...(zona_id && { zona_id }),
      ...(tipo && { tipo }),
      // En $and: así no pisa el filtro por objeto_id
      ...(parroquia && { $and: [{ objeto_id: { $in: await this.parroquias.idsDeTrampas(parroquia) } }] }),
      ...((desde || hasta) && {
        timestamp: { ...(desde && { $gte: new Date(desde) }), ...(hasta && { $lt: new Date(hasta) }) },
      }),
    };
    const [lista, total] = await Promise.all([
      this.inspecciones
        .find(filtro)
        .sort({ timestamp: -1, _id: 1 })
        .skip((pagina - 1) * tamano)
        .limit(tamano)
        .toArray(),
      this.inspecciones.countDocuments(filtro),
    ]);
    return { lista: lista.map(salida), total };
  }

  async resumen(tecnico: number) {
    const { hoy, semana } = inicios();
    const desde = (fecha: Date) => ({ $sum: { $cond: [{ $gte: ['$timestamp', fecha] }, 1, 0] } });
    const [r] = await this.inspecciones
      .aggregate([
        { $match: { tecnico_id: tecnico } },
        {
          $group: {
            _id: null,
            hoy: desde(hoy),
            semana: desde(semana),
            total: { $sum: 1 },
            positivas: { $sum: { $cond: [{ $gt: ['$formulario.huevos', 0] }, 1, 0] } },
            huevos: { $sum: '$formulario.huevos' },
          },
        },
        { $project: { _id: 0 } },
      ])
      .toArray();
    return r ?? { hoy: 0, semana: 0, total: 0, positivas: 0, huevos: 0 };
  }

  async foto(inspeccionId: string, fotoId: string, tecnico?: number, mini = false) {
    const noExiste = new NotFoundException('La foto no existe');
    if (!UUID.test(inspeccionId) || !ObjectId.isValid(fotoId)) throw noExiste;
    const _id = new ObjectId(fotoId);
    const inspeccion = await this.inspecciones.findOne({
      _id: inspeccionId.toLowerCase(),
      fotos: _id,
      ...(tecnico !== undefined && { tecnico_id: tecnico }),
    });
    const [archivo] = inspeccion ? await this.fotos.find({ _id }).toArray() : [];
    if (!archivo) throw noExiste;
    const original = this.fotos.openDownloadStream(_id);
    if (mini) return { tipo: 'image/jpeg', contenido: Readable.from([await miniatura(await buffer(original))]) };
    return { tipo: String(archivo.metadata?.contentType), contenido: original };
  }
}

function mensajes(errores: ValidationError[], prefijo = ''): string[] {
  return errores.flatMap((e) => [
    ...Object.values(e.constraints ?? {}).map((m) => prefijo + m),
    ...mensajes(e.children ?? [], `${prefijo}${e.property}.`),
  ]);
}
