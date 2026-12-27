import { Body, Controller, Get, Param, Patch, Query, Req, StreamableFile } from '@nestjs/common';
import { Roles } from '../auth/roles';
import { FotoSinCopia } from '../inspecciones/inspecciones.controller';
import { CambioRevisionDto, FiltrosRevisionDto } from './dto';
import { RevisionService } from './revision.service';

/**
 * Bandeja de revisión de reportes ciudadanos. Solo SUPERVISOR y ADMIN; nunca devuelve quién
 * reportó. Debe registrarse antes que InspeccionesController: `revision` no es un `:id`.
 */
@Controller('api/inspecciones/revision')
@Roles('SUPERVISOR', 'ADMIN')
export class RevisionController {
  constructor(private readonly revision: RevisionService) {}

  @Get()
  listar(@Query() filtros: FiltrosRevisionDto) {
    return this.revision.listar(filtros);
  }

  // `resumen` va antes que cualquier ruta con `:id`
  @Get('resumen')
  resumen() {
    return this.revision.resumen();
  }

  @Get(':id/foto')
  @FotoSinCopia()
  async foto(@Param('id') id: string, @Req() req: any) {
    return new StreamableFile(await this.revision.foto(id, String(req.usuario.sub)), { type: 'image/jpeg' });
  }

  @Patch(':id')
  cambiar(@Param('id') id: string, @Body() dto: CambioRevisionDto, @Req() req: any) {
    return this.revision.cambiar(id, dto, String(req.usuario.sub));
  }
}
