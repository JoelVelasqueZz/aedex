import { Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { LECTURA, Roles } from '../auth/roles';
import { CoberturaService } from './cobertura.service';

@Controller('api/trampas/cobertura')
@Roles(...LECTURA)
export class CoberturaController {
  constructor(private readonly cobertura: CoberturaService) {}

  @Get()
  consultar(@Query('semana') semana?: string) {
    return this.cobertura.consultar(semana);
  }

  /** Rehace activas y visitadas desde MongoDB. */
  @Post('reconstruir')
  @HttpCode(200)
  @Roles('ADMIN')
  reconstruir() {
    return this.cobertura.reconstruir();
  }
}
