import {
  Body, Controller, Get, Param, Post, Query, Req, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { LECTURA, Roles } from '../auth/roles';
import { FiltrosInspeccionDto } from './dto';
import { Foto, InspeccionesService } from './inspecciones.service';

export const MAXIMO_FOTO = 5 * 1024 * 1024;

@Controller('api/inspecciones')
@Roles(...LECTURA)
export class InspeccionesController {
  constructor(private readonly inspecciones: InspeccionesService) {}

  /** Multipart: `datos` (JSON) y `foto` opcional. 201 si es nueva, 200 si ya existía. */
  @Post()
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: MAXIMO_FOTO, files: 1, fields: 1 } }))
  async registrar(
    @Body('datos') datos: string,
    @UploadedFile() foto: Foto | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const r = await this.inspecciones.registrar(datos, foto, req.usuario, req.headers.authorization);
    res.status(r.nueva ? 201 : 200);
    return r.inspeccion;
  }

  /** El cuerpo sigue siendo un arreglo; el total va en X-Total-Count. */
  @Get()
  async listar(@Query() filtros: FiltrosInspeccionDto, @Res({ passthrough: true }) res: any) {
    const { lista, total } = await this.inspecciones.listar(filtros);
    res.setHeader('X-Total-Count', total);
    return lista;
  }

  @Get(':id/fotos/:fotoId')
  async foto(@Param('id') id: string, @Param('fotoId') fotoId: string) {
    const { tipo, contenido } = await this.inspecciones.foto(id, fotoId);
    return new StreamableFile(contenido, { type: tipo });
  }
}
