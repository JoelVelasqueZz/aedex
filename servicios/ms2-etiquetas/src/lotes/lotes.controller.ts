import { Body, Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Peticion, Respuesta } from '../http';
import { ESCRITURA, Roles } from '../auth/roles';
import { CrearLoteDto } from './lotes.dto';
import { LotesService } from './lotes.service';

/** Se registra antes que ObjetosController: si no, `lotes` caería en `/api/objetos/:id`. */
@Controller('api/objetos/lotes')
@Roles(...ESCRITURA)
export class LotesController {
  constructor(private readonly lotes: LotesService) {}

  @Post()
  async crear(
    @Body() dto: CrearLoteDto,
    @Req() req: Peticion,
    @Res({ passthrough: true }) res: Respuesta,
  ) {
    const r = await this.lotes.crear(dto, req.usuario.sub);
    res.status(r.nuevo ? 201 : 200);
    return r.lote;
  }

  @Get()
  listar() {
    return this.lotes.listar();
  }
}
