import {
  Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Req, Res, StreamableFile, UploadedFile, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../auth/roles';
import { FotoSinCopia, MAXIMO_FOTO } from '../inspecciones/inspecciones.controller';
import { EdicionReporteDto } from './dto';
import { ReportesService } from './reportes.service';

/** Reporte ciudadano de criaderos. Solo CIUDADANO, y cada quien ve solo lo suyo. */
@Controller('api/inspecciones/reportes')
@Roles('CIUDADANO')
export class ReportesController {
  constructor(private readonly reportes: ReportesService) {}

  /** Multipart: `datos` (JSON) y `foto` opcional. 201 si es nuevo, 200 si ya existía. */
  @Post()
  @UseInterceptors(FileInterceptor('foto', { limits: { fileSize: MAXIMO_FOTO, files: 1, fields: 1 } }))
  async crear(
    @Body('datos') datos: string,
    @UploadedFile() foto: { buffer: Buffer } | undefined,
    @Req() req: any,
    @Res({ passthrough: true }) res: any,
  ) {
    const r = await this.reportes.crear(datos, foto?.buffer, String(req.usuario.sub), req.ip);
    res.status(r.nueva ? 201 : 200);
    return r.reporte;
  }

  @Get('mios')
  mios(@Req() req: any) {
    return this.reportes.mios(String(req.usuario.sub));
  }

  // `mios` va antes que `:id`
  @Get(':id')
  detalle(@Param('id') id: string, @Req() req: any) {
    return this.reportes.detalle(id, String(req.usuario.sub));
  }

  @Get(':id/foto')
  @FotoSinCopia()
  async foto(@Param('id') id: string, @Req() req: any) {
    return new StreamableFile(await this.reportes.foto(id, String(req.usuario.sub)), { type: 'image/jpeg' });
  }

  /** No borra: deja de contar y pierde la foto. Repetirlo responde igual. */
  @Post(':id/anular')
  @HttpCode(200)
  anular(@Param('id') id: string, @Req() req: any) {
    return this.reportes.anular(id, String(req.usuario.sub));
  }

  @Delete(':id/foto')
  quitarFoto(@Param('id') id: string, @Req() req: any) {
    return this.reportes.quitarFoto(id, String(req.usuario.sub));
  }

  /** JSON completo de lo editable; el ValidationPipe global rechaza cualquier otro campo. */
  @Put(':id')
  reemplazar(@Param('id') id: string, @Body() dto: EdicionReporteDto, @Req() req: any) {
    return this.reportes.reemplazar(id, dto, String(req.usuario.sub));
  }

  // `mios` va antes que `:id`
  @Delete('mios')
  borrarTodos(@Req() req: any) {
    return this.reportes.borrarTodos(String(req.usuario.sub));
  }

  @Delete(':id')
  @HttpCode(204)
  borrar(@Param('id') id: string, @Req() req: any) {
    return this.reportes.borrar(id, String(req.usuario.sub));
  }
}
