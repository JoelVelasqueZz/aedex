import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  StreamableFile,
} from '@nestjs/common';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { CrearEtiquetaDto, ActualizarEtiquetaDto, VerificarDto } from './etiquetas.dto';
import { EtiquetasService } from './etiquetas.service';

@Controller('api')
@Roles(...LECTURA)
export class EtiquetasController {
  constructor(private readonly etiquetas: EtiquetasService) {}

  @Post('objetos/:id/etiquetas')
  @Roles(...ESCRITURA)
  crear(@Param('id', ParseUUIDPipe) objetoId: string, @Body() dto: CrearEtiquetaDto) {
    return this.etiquetas.crear(objetoId, dto.canal);
  }

  @Get('etiquetas/:id/qr.png')
  @Header('Content-Type', 'image/png')
  async qr(@Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.etiquetas.qr(id));
  }

  @Patch('etiquetas/:id')
  @Roles(...ESCRITURA)
  actualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarEtiquetaDto) {
    return this.etiquetas.actualizar(id, dto);
  }

  /** Lo usará inspection-service para validar un escaneo. */
  @Post('etiquetas/verificar')
  @HttpCode(200)
  verificar(@Body() dto: VerificarDto) {
    return this.etiquetas.verificar(dto);
  }
}
