import { Controller, Get, Header } from '@nestjs/common';
import { Publico } from '../auth/roles';
import { PublicoService } from './publico.service';

/** Sin sesión y sin parámetros: siempre la misma respuesta para todos. */
@Controller('api/publico')
@Publico()
export class PublicoController {
  constructor(private readonly publico: PublicoService) {}

  @Get('mapa')
  @Header('Cache-Control', 'public, max-age=300')
  mapa() {
    return this.publico.mapa();
  }

  @Get('contornos')
  @Header('Cache-Control', 'public, max-age=300')
  contornos() {
    return this.publico.contornos();
  }
}
