import {
  Body, Controller, Get, Header, Param, Post, Query, Req, Res, StreamableFile, UploadedFiles, UseInterceptors,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Usuario } from '../auth/jwt-roles.guard';
import { LECTURA, Roles } from '../auth/roles';
import { FiltrosInspeccionDto, TamanoFotoDto } from './dto';
import { Foto, InspeccionesService } from './inspecciones.service';

export const MAXIMO_FOTO = 5 * 1024 * 1024;
export const MAXIMO_FOTOS = 4;
/** Las fotos piden sesión: el navegador no debe guardarlas para después de cerrarla. */
export const FotoSinCopia = () => Header('Cache-Control', 'no-store');

/** El técnico solo ve lo suyo; supervisor y administrador, todo (salvo que pidan `mias`). */
const soloDe = (usuario: Usuario, mias = false) =>
  mias || usuario.rol === 'TECNICO' ? Number(usuario.sub) : undefined;

@Controller('api/inspecciones')
@Roles(...LECTURA)
export class InspeccionesController {
  constructor(private readonly inspecciones: InspeccionesService) {}

  /**
   * Multipart: `datos` (JSON) y hasta 4 fotos en `fotos`. `foto` sigue valiendo para las
   * colas de versiones anteriores de la app. 201 si es nueva, 200 si ya existía.
   */
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor([{ name: 'fotos', maxCount: MAXIMO_FOTOS }, { name: 'foto', maxCount: 1 }], {
      limits: { fileSize: MAXIMO_FOTO, files: MAXIMO_FOTOS, fields: 1 },
    }),
  )
  async registrar(
    @Body('datos') datos: string,
    @UploadedFiles() partes: { fotos?: Foto[]; foto?: Foto[] } | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const fotos = [...(partes?.foto ?? []), ...(partes?.fotos ?? [])];
    const r = await this.inspecciones.registrar(datos, fotos, req.usuario, req.headers.authorization);
    res.status(r.nueva ? 201 : 200);
    return r.inspeccion;
  }

  /** El cuerpo sigue siendo un arreglo; el total va en X-Total-Count. */
  @Get()
  async listar(@Query() filtros: FiltrosInspeccionDto, @Req() req: any, @Res({ passthrough: true }) res: any) {
    const { lista, total } = await this.inspecciones.listar(filtros, soloDe(req.usuario, !!filtros.mias));
    res.setHeader('X-Total-Count', total);
    return lista;
  }

  /** «Mis números»: conteos del propio técnico, nunca de otro. */
  @Get('mias/resumen')
  resumen(@Req() req: any) {
    return this.inspecciones.resumen(Number(req.usuario.sub));
  }

  @Get(':id/fotos/:fotoId')
  @FotoSinCopia()
  async foto(@Param('id') id: string, @Param('fotoId') fotoId: string, @Query() { mini }: TamanoFotoDto, @Req() req: any) {
    const { tipo, contenido } = await this.inspecciones.foto(id, fotoId, soloDe(req.usuario), !!mini);
    return new StreamableFile(contenido, { type: tipo });
  }
}
