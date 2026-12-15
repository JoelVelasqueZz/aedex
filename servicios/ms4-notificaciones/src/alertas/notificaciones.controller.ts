import { Controller, Get, Inject, Query, Req, Res } from '@nestjs/common';
import { ESCRITURA, Roles } from '../auth/roles';
import { CONFIG, Config } from '../config';
import { AlertasService } from './alertas.service';
import { Difusion } from './difusion';
import { FiltrosAlertasDto } from './dto';

/** Solo SUPERVISOR y ADMIN. */
@Controller('api/notificaciones')
@Roles(...ESCRITURA)
export class NotificacionesController {
  constructor(
    private readonly alertas: AlertasService,
    private readonly difusion: Difusion,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  /** Única fuente de los cortes de severidad; el mapa del panel dibuja con estos. */
  @Get('umbrales')
  umbrales() {
    return this.config.umbrales;
  }

  @Get()
  listar(@Query() filtros: FiltrosAlertasDto) {
    return this.alertas.listar(filtros);
  }

  /** SSE. El token va en la cabecera Authorization, nunca en la URL. */
  @Get('stream')
  stream(@Req() req: any, @Res() res: any) {
    void this.difusion.abrir(res, req.headers['last-event-id'], req.usuario.exp);
  }
}
