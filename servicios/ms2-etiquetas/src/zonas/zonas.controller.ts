import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { CrearZonaDto, ActualizarZonaDto } from './zonas.dto';
import { ZonasService } from './zonas.service';

@Controller('api/zonas')
@Roles(...LECTURA)
export class ZonasController {
  constructor(private readonly zonas: ZonasService) {}

  @Get()
  listar() {
    return this.zonas.listar();
  }

  @Get(':id')
  obtener(@Param('id') id: string) {
    return this.zonas.obtener(id);
  }

  @Post()
  @Roles(...ESCRITURA)
  crear(@Body() dto: CrearZonaDto) {
    return this.zonas.crear(dto);
  }

  @Patch(':id')
  @Roles(...ESCRITURA)
  actualizar(@Param('id') id: string, @Body() dto: ActualizarZonaDto) {
    return this.zonas.actualizar(id, dto);
  }
}
