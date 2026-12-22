import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type { Peticion } from '../http';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { CrearObjetoDto, ActualizarObjetoDto, FiltrosObjetoDto } from './objetos.dto';
import { ObjetosService } from './objetos.service';

@Controller('api/objetos')
@Roles(...LECTURA)
export class ObjetosController {
  constructor(private readonly objetos: ObjetosService) {}

  @Get()
  listar(@Query() filtros: FiltrosObjetoDto) {
    return this.objetos.listar(filtros);
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.objetos.obtener(id);
  }

  @Post()
  @Roles(...ESCRITURA)
  crear(@Body() dto: CrearObjetoDto) {
    return this.objetos.crear(dto);
  }

  /** Para "borrar" un objeto se pasa a estado RETIRADO. */
  @Patch(':id')
  @Roles(...ESCRITURA)
  actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarObjetoDto,
    @Req() req: Peticion,
  ) {
    return this.objetos.actualizar(id, dto, req.usuario.sub);
  }
}
