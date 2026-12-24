import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Filter, GridFSBucket } from 'mongodb';
import { AuditoriaService } from '../inspecciones/auditoria';
import {
  CANTONES, EstadoReporte, EstadoRevision, ESTADOS_REVISION, MAXIMO_HISTORIAL, MOTIVOS_POR_ESTADO, Reporte, TRANSICIONES,
  UUID,
} from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { ParroquiasService } from '../parroquias/parroquias.service';
import { mismoContenido, versionDe } from './contenido';
import { CambioRevisionDto, FiltrosRevisionDto } from './dto';

const POR_DEFECTO = 50;
/** Zona horaria de El Oro: los días del resumen se cuentan ahí, no en UTC. */
const ZONA = 'America/Guayaquil';
const DIA_MS = 24 * 60 * 60 * 1000;

const estadoDe = (r: Pick<Reporte, 'revision'>): EstadoReporte => r.revision?.estado ?? 'RECIBIDO';

/** Lo anulado por su autor no entra en ningún conteo. */
const VIGENTE = { 'revision.estado': { $ne: 'ANULADO' as const } };

/** Sin `revision` el reporte está RECIBIDO: los anteriores a la revisión no se migraron. */
const conEstado = (estado: EstadoReporte): Filter<Reporte> =>
  estado === 'RECIBIDO'
    ? { $or: [{ revision: { $exists: false } }, { 'revision.estado': 'RECIBIDO' }] }
    : { 'revision.estado': estado };

/** Lo que ve quien revisa: nunca el autor. La ubicación ya está redondeada a unos 100 m. */
export const salidaRevision = (r: Reporte) => ({
  id: r._id,
  tipo_criadero: r.tipo_criadero,
  ...(r.canton && { canton: r.canton }),
  ubicacion: { lat: r.ubicacion.coordinates[1], lng: r.ubicacion.coordinates[0] },
  tiene_foto: !!r.foto,
  ...(r.publicar_foto !== undefined && { publicar_foto: r.publicar_foto }),
  ...(r.ubicacion_aproximada && { ubicacion_aproximada: true }),
  simulado: r.simulado,
  creado_en: r.creado_en,
  estado: estadoDe(r),
  ...(r.revision?.motivo && { motivo: r.revision.motivo }),
  ...(r.revision && { actualizado_en: r.revision.actualizado_en, revisor_id: r.revision.revisor_id }),
  version: versionDe(r),
});

const CAMBIADO = 'La persona cambió este reporte; revísalo de nuevo';

/** Bandeja de revisión de reportes ciudadanos (SUPERVISOR y ADMIN). */
@Injectable()
export class RevisionService {
  private readonly fotos: GridFSBucket;

  constructor(
    private readonly bd: BaseDatos,
    private readonly auditoria: AuditoriaService,
    private readonly parroquias: ParroquiasService,
  ) {
    this.fotos = new GridFSBucket(bd.db, { bucketName: 'fotos_reportes' });
  }

  private get reportes() {
    return this.bd.db.collection<Reporte>('reportes_ciudadanos');
  }

  /** Lo más reciente primero. `siguiente` es el cursor (`antes`) de la página que sigue, o null. */
  async listar({ estado, canton, tipo, parroquia, antes, limite }: FiltrosRevisionDto) {
    const tamano = limite ?? POR_DEFECTO;
    const filtro: Filter<Reporte> = {
      ...(estado && conEstado(estado)),
      ...(canton && { canton }),
      ...(tipo && { tipo_criadero: tipo }),
      ...(parroquia && (await this.parroquias.enParroquia(parroquia))),
      ...(antes && { creado_en: { $lt: new Date(antes) } }),
    };
    const lista = await this.reportes.find(filtro).sort({ creado_en: -1, _id: -1 }).limit(tamano + 1).toArray();
    const pagina = lista.slice(0, tamano);
    return {
      items: pagina.map(salidaRevision),
      siguiente: lista.length > tamano ? pagina[pagina.length - 1].creado_en.toISOString() : null,
    };
  }

  /** Conteos para las métricas: todos los estados aparecen, también con 0. */
  async resumen(ahora = new Date()) {
    const desde = (dias: number) => new Date(ahora.getTime() - dias * DIA_MS);
    const [r] = await this.reportes
      .aggregate<{
        estados: { _id: EstadoReporte; n: number }[];
        tipos: { _id: string; n: number }[];
        cantones: { _id: string; n: number }[];
        dias: { _id: string; n: number }[];
        recientes: { n: number }[];
        atrasados: { n: number }[];
      }>([
        {
          $facet: {
            estados: [{ $group: { _id: { $ifNull: ['$revision.estado', 'RECIBIDO'] }, n: { $sum: 1 } } }],
            tipos: [{ $match: VIGENTE }, { $group: { _id: '$tipo_criadero', n: { $sum: 1 } } }],
            cantones: [{ $match: VIGENTE }, { $group: { _id: { $ifNull: ['$canton', 'SIN_DATO'] }, n: { $sum: 1 } } }],
            dias: [
              { $match: { creado_en: { $gte: desde(14) }, ...VIGENTE } },
              { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$creado_en', timezone: ZONA } }, n: { $sum: 1 } } },
            ],
            recientes: [{ $match: { creado_en: { $gte: desde(7) }, ...VIGENTE } }, { $count: 'n' }],
            atrasados: [{ $match: { creado_en: { $lt: desde(2) }, ...conEstado('RECIBIDO') } }, { $count: 'n' }],
          },
        },
      ])
      .toArray();

    const por = (filas: { _id: string; n: number }[]) => Object.fromEntries(filas.map((f) => [f._id, f.n]));
    const estados = por(r.estados);
    const dias = por(r.dias);
    const porDia = Array.from({ length: 14 }, (_, i) => {
      const dia = new Intl.DateTimeFormat('en-CA', { timeZone: ZONA }).format(desde(13 - i));
      return { dia, n: dias[dia] ?? 0 };
    });
    return {
      total: ESTADOS_REVISION.reduce((suma, e) => suma + (estados[e] ?? 0), 0),
      anulados: estados.ANULADO ?? 0,
      por_estado: Object.fromEntries(ESTADOS_REVISION.map((e) => [e, estados[e] ?? 0])),
      por_tipo: por(r.tipos),
      por_canton: Object.fromEntries([...CANTONES, 'SIN_DATO'].map((c) => [c, por(r.cantones)[c] ?? 0])),
      ultimos_7_dias: r.recientes[0]?.n ?? 0,
      sin_revisar_mas_de_48h: r.atrasados[0]?.n ?? 0,
      por_dia: porDia,
    };
  }

  /** La foto la ve siempre el equipo de revisión: «No publicar mi foto» solo frena un uso público futuro. */
  async foto(id: string, usuarioId: string) {
    const noExiste = new NotFoundException('La foto no existe');
    if (!UUID.test(id)) throw noExiste;
    const reporte = await this.reportes.findOne({ _id: id.toLowerCase() }, { projection: { foto: 1 } });
    if (!reporte?.foto) throw noExiste;
    await this.auditoria.registrar({
      accion: 'reporte.foto_vista',
      usuario_id: Number(usuarioId) || undefined,
      detalle: { reporte_id: reporte._id },
    });
    return this.fotos.openDownloadStream(reporte.foto);
  }

  /**
   * Cambia el estado de un reporte. Pide el estado que quien revisa estaba viendo: si otra
   * persona ya lo cambió, responde 409 con el estado actual y no pisa nada. Con `version`
   * tampoco cierra algo que su autor cambió entretanto.
   */
  async cambiar(id: string, { estado_esperado: esperado, estado, motivo, version }: CambioRevisionDto, revisorId: string) {
    const noExiste = new NotFoundException('El reporte no existe');
    if (!UUID.test(id)) throw noExiste;
    const _id = id.toLowerCase();

    // Los motivos son solo los predefinidos de ese estado: ni texto libre ni motivo de otro estado
    const permitidos = (MOTIVOS_POR_ESTADO as Partial<Record<EstadoRevision, readonly string[]>>)[estado];
    if (permitidos && !(motivo && permitidos.includes(motivo))) {
      throw new BadRequestException(`El estado ${estado} lleva uno de estos motivos: ${permitidos.join(', ')}`);
    }
    if (!permitidos && motivo) throw new BadRequestException(`El estado ${estado} no lleva motivo`);
    if (!TRANSICIONES[esperado].includes(estado)) {
      throw new ConflictException({ statusCode: 409, message: `No se puede pasar de ${esperado} a ${estado}`, estado_actual: esperado });
    }

    const visto = version ? await this.reportes.findOne({ _id }) : null;
    if (visto && estadoDe(visto) === esperado && versionDe(visto) !== version) throw this.cambiado(visto);

    const ahora = new Date();
    const reporte = await this.reportes.findOneAndUpdate(
      { _id, ...conEstado(esperado), ...(visto && { $and: [mismoContenido(visto)] }) },
      {
        $set: {
          'revision.estado': estado,
          'revision.revisor_id': revisorId,
          'revision.actualizado_en': ahora,
          ...(motivo && { 'revision.motivo': motivo }),
        },
        ...(!motivo && { $unset: { 'revision.motivo': '' as const } }),
        $push: {
          'revision.historial': {
            $each: [{ estado, ...(motivo && { motivo }), revisor_id: revisorId, en: ahora }],
            $slice: -MAXIMO_HISTORIAL,
          },
        },
      },
      { returnDocument: 'after' },
    );
    if (!reporte) {
      const actual = await this.reportes.findOne({ _id });
      if (!actual) throw noExiste;
      const estadoActual = estadoDe(actual);
      // El estado sigue igual: lo que cambió entretanto fue el contenido
      if (version && estadoActual === esperado) throw this.cambiado(actual);
      throw new ConflictException({
        statusCode: 409,
        message: estadoActual === 'ANULADO'
          ? 'La persona anuló este reporte'
          : 'Otra persona ya cambió este reporte; se muestra su estado actual',
        estado_actual: estadoActual,
      });
    }
    await this.auditoria.registrar({
      accion: 'reporte.revisado',
      usuario_id: Number(revisorId) || undefined,
      detalle: { reporte_id: _id, de: esperado, a: estado, ...(motivo && { motivo }) },
    });
    return salidaRevision(reporte);
  }

  private cambiado(actual: Reporte) {
    return new ConflictException({
      statusCode: 409, message: CAMBIADO, estado_actual: estadoDe(actual), reporte: salidaRevision(actual),
    });
  }
}
