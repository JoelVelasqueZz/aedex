import { Controller, Get, Header, Param, ParseUUIDPipe, StreamableFile } from '@nestjs/common';
import { ESCRITURA, Roles } from '../auth/roles';
import { ImpresionService, Pdf } from './impresion.service';

/** Los PDF llevan la firma de cada etiqueta: ni caché ni acceso para el técnico. */
@Controller('api/objetos')
@Roles(...ESCRITURA)
export class ImpresionController {
  constructor(private readonly impresion: ImpresionService) {}

  @Get('lotes/:id/qr.pdf')
  @Header('Cache-Control', 'no-store')
  async lote(@Param('id', ParseUUIDPipe) id: string) {
    return archivo(await this.impresion.lote(id));
  }

  @Get(':id/qr.pdf')
  @Header('Cache-Control', 'no-store')
  async una(@Param('id', ParseUUIDPipe) id: string) {
    return archivo(await this.impresion.una(id));
  }
}

const archivo = ({ nombre, contenido }: Pdf) =>
  new StreamableFile(contenido, {
    type: 'application/pdf',
    disposition: `attachment; filename="${nombre}"`,
    length: contenido.length,
  });
