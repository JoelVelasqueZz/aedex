import { BadRequestException, Controller, Get, Query } from '@nestjs/common';
import { IsISO8601, IsOptional } from 'class-validator';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { ParroquiasService } from './parroquias.service';

export class PeriodoParroquiasDto {
  /** Desde (incluida) y hasta (excluida). */
  @IsOptional() @IsISO8601({ strict: true })
  desde?: string;

  @IsOptional() @IsISO8601({ strict: true })
  hasta?: string;
}

/** Solo personal: en una parroquia pequeña, un conteo de 1 o 2 podría señalar una casa. */
@Controller('api/parroquias')
@Roles(...LECTURA)
export class ParroquiasController {
  constructor(private readonly parroquias: ParroquiasService) {}

  @Get()
  listar() {
    return this.parroquias.listar();
  }

  @Get('geojson')
  geojson() {
    return this.parroquias.geojson();
  }

  /** El técnico solo ve sus propias lecturas, así que los conteos son de supervisión. */
  @Get('resumen')
  @Roles(...ESCRITURA)
  resumen(@Query() { desde, hasta }: PeriodoParroquiasDto) {
    const p = { desde: desde ? new Date(desde) : undefined, hasta: hasta ? new Date(hasta) : undefined };
    if (p.desde && p.hasta && p.desde > p.hasta) throw new BadRequestException('desde no puede ser posterior a hasta');
    return this.parroquias.resumen(p);
  }
}
