import { Body, Controller, Get, Param, ParseUUIDPipe, Post, Req, Res } from '@nestjs/common';
import type { Peticion, Respuesta } from '../http';
import { ESCRITURA, Roles } from '../auth/roles';
import { EscaneoDto } from './instalacion.dto';
import { InstalacionService } from './instalacion.service';

/** Se registra antes que ObjetosController: si no, `instalaciones` caería en `/api/objetos/:id`. */
@Controller('api/objetos/instalaciones')
@Roles(...ESCRITURA)
export class InstalacionesController {
  constructor(private readonly instalacion: InstalacionService) {}

  @Get()
  listar() {
    return this.instalacion.instaladas();
  }
}

@Controller('api/objetos/:id')
export class InstalacionController {
  constructor(private readonly instalacion: InstalacionService) {}

  /** Primer escaneo: 201 si la instala, 200 si ese envío ya estaba guardado. */
  @Post('instalacion')
  @Roles('TECNICO')
  async instalar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EscaneoDto,
    @Req() req: Peticion,
    @Res({ passthrough: true }) res: Respuesta,
  ) {
    const r = await this.instalacion.mover('INSTALACION', id, dto, req.usuario.sub);
    res.status(r.nuevo ? 201 : 200);
    return r.objeto;
  }

  @Post('reubicacion')
  @Roles(...ESCRITURA)
  async reubicar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EscaneoDto,
    @Req() req: Peticion,
    @Res({ passthrough: true }) res: Respuesta,
  ) {
    const r = await this.instalacion.mover('REUBICACION', id, dto, req.usuario.sub);
    res.status(r.nuevo ? 201 : 200);
    return r.objeto;
  }

  /** Lleva la posición y la hora de quien escaneó: solo para supervisión. */
  @Get('movimientos')
  @Roles(...ESCRITURA)
  historial(@Param('id', ParseUUIDPipe) id: string) {
    return this.instalacion.historial(id);
  }
}
