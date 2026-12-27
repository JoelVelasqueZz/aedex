import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AsignacionesController } from './asignaciones/asignaciones.controller';
import { AsignacionesService } from './asignaciones/asignaciones.service';
import { JwtRolesGuard } from './auth/jwt-roles.guard';
import { CONFIG, Config, cargarConfig } from './config';
import { PublicadorInspecciones } from './eventos/publicador';
import { GeolabController } from './geolab/geolab.controller';
import { GeolabService } from './geolab/geolab.service';
import { HealthController } from './health';
import { AuditoriaService } from './inspecciones/auditoria';
import { InspeccionesController } from './inspecciones/inspecciones.controller';
import { InspeccionesService } from './inspecciones/inspecciones.service';
import { VerificadorEtiquetas } from './inspecciones/verificador';
import { BaseDatos } from './mongo/base-datos';
import { ParroquiasController } from './parroquias/parroquias.controller';
import { ParroquiasService } from './parroquias/parroquias.service';
import { CachePublica } from './publico/cache';
import { PublicoController } from './publico/publico.controller';
import { PublicoService } from './publico/publico.service';
import { ReportesController } from './reportes/reportes.controller';
import { ReportesService } from './reportes/reportes.service';
import { RevisionController } from './reportes/revision.controller';
import { RevisionService } from './reportes/revision.service';
import { ParticipacionController } from './participacion/participacion.controller';
import { ParticipacionService } from './participacion/participacion.service';
import { CoberturaController } from './trampas/cobertura.controller';
import { CoberturaService } from './trampas/cobertura.service';
import { ConsumidorTags } from './trampas/consumidor';
import { TrampasController, TrampasService } from './trampas/trampas';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: cargarConfig().jwtSecret,
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [
    // RevisionController antes que InspeccionesController: /api/inspecciones/revision no es un :id
    HealthController, TrampasController, RevisionController, InspeccionesController, ReportesController, GeolabController,
    CoberturaController, ParticipacionController, ParroquiasController, PublicoController,
    AsignacionesController,
  ],
  providers: [
    { provide: CONFIG, useFactory: () => cargarConfig() },
    { provide: BaseDatos, useFactory: (c: Config) => BaseDatos.conectar(c), inject: [CONFIG] },
    { provide: APP_GUARD, useClass: JwtRolesGuard },
    ConsumidorTags,
    ParroquiasService,
    TrampasService,
    AuditoriaService,
    VerificadorEtiquetas,
    InspeccionesService,
    PublicadorInspecciones,
    GeolabService,
    ReportesService,
    RevisionService,
    CoberturaService,
    ParticipacionService,
    CachePublica,
    PublicoService,
    AsignacionesService,
  ],
})
export class AppModule {}

export function configurarApp(app: INestApplication): void {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  // req.ip sale de X-Forwarded-For contando desde el final tantos saltos como proxies
  // haya de verdad (gateway = 1; Caddy y gateway = 2). Lo anterior lo escribe el cliente.
  app.getHttpAdapter().getInstance().set('trust proxy', app.get<Config>(CONFIG).saltosProxy);
  app.enableShutdownHooks();
}
