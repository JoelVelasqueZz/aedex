import { BadRequestException, Body, Controller, Get, Param, ParseIntPipe, Put, Req } from '@nestjs/common';
import { ArrayMaxSize, ArrayUnique, IsArray, Matches } from 'class-validator';
import { ESCRITURA, Roles } from '../auth/roles';
import { CODIGO_PARROQUIA } from '../dominio';
import { AsignacionesService } from './asignaciones.service';

export class AsignacionDto {
  @IsArray() @ArrayMaxSize(100) @ArrayUnique() @Matches(CODIGO_PARROQUIA, { each: true })
  parroquias: string[];
}

/** Qué parroquias recorre cada técnico. Ordena lo que la app enseña primero; no es un permiso. */
@Controller('api/asignaciones')
@Roles(...ESCRITURA)
export class AsignacionesController {
  constructor(private readonly asignaciones: AsignacionesService) {}

  @Get()
  listar() {
    return this.asignaciones.listar();
  }

  @Get('mias')
  @Roles('TECNICO')
  mias(@Req() req: any) {
    return this.asignaciones.de(Number(req.usuario.sub));
  }

  @Put(':tecnicoId')
  asignar(@Param('tecnicoId', ParseIntPipe) tecnicoId: number, @Body() { parroquias }: AsignacionDto, @Req() req: any) {
    if (tecnicoId < 1) throw new BadRequestException('El técnico no es válido');
    return this.asignaciones.asignar(tecnicoId, parroquias, Number(req.usuario.sub));
  }
}
