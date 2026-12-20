import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ESCRITURA, Roles } from '../auth/roles';
import { ParticipacionService } from './participacion.service';

/** Conteos agregados de participación ciudadana. Aparte de ReportesController, que es solo CIUDADANO. */
@Controller('api/inspecciones/participacion')
@Roles(...ESCRITURA)
export class ParticipacionController {
  constructor(private readonly participacion: ParticipacionService) {}

  @Get()
  consultar(@Query('semana') semana?: string) {
    return this.participacion.consultar(semana);
  }

  @Post('reconstruir')
  @HttpCode(200)
  @Roles('ADMIN')
  reconstruir() {
    return this.participacion.reconstruir();
  }
}
