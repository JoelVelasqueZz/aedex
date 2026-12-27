import { Controller, Get, INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtRolesGuard } from './auth/jwt-roles.guard';
import { Publico } from './auth/roles';
import { CONFIG, cargarConfig } from './config';
import { EtiquetasController } from './etiquetas/etiquetas.controller';
import { EtiquetasService } from './etiquetas/etiquetas.service';
import { FirmaService } from './etiquetas/firma.service';
import { EventosService } from './eventos/eventos.service';
import { ImpresionController } from './impresion/impresion.controller';
import { ImpresionService } from './impresion/impresion.service';
import { InstalacionController, InstalacionesController } from './instalacion/instalacion.controller';
import { InstalacionService } from './instalacion/instalacion.service';
import { LotesController } from './lotes/lotes.controller';
import { LotesService } from './lotes/lotes.service';
import { Inicial1765600000000 } from './migraciones/1765600000000-Inicial';
import { Lote1765700000000 } from './migraciones/1765700000000-Lote';
import { Instalacion1766400000000 } from './migraciones/1766400000000-Instalacion';
import { ObjetosController } from './objetos/objetos.controller';
import { ObjetosService } from './objetos/objetos.service';
import { ZonasController } from './zonas/zonas.controller';
import { ZonasService } from './zonas/zonas.service';

@Controller('health')
@Publico()
export class HealthController {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  @Get()
  async estado() {
    await this.ds.query('SELECT 1');
    return { status: 'ok' };
  }
}

@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      useFactory: () => {
        const { db } = cargarConfig();
        return {
          type: 'postgres',
          host: db.host,
          port: db.port,
          database: db.nombre,
          username: db.usuario,
          password: db.clave,
          migrations: [Inicial1765600000000, Lote1765700000000, Instalacion1766400000000],
          migrationsRun: true,
          synchronize: false,
        };
      },
    }),
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: cargarConfig().jwtSecret,
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [
    HealthController,
    ZonasController,
    LotesController, // antes que ObjetosController: /objetos/lotes no es un /objetos/:id
    InstalacionesController, // ídem
    ObjetosController,
    InstalacionController,
    ImpresionController,
    EtiquetasController,
  ],
  providers: [
    { provide: CONFIG, useFactory: () => cargarConfig() },
    { provide: APP_GUARD, useClass: JwtRolesGuard },
    EventosService,
    FirmaService,
    ZonasService,
    ObjetosService,
    EtiquetasService,
    LotesService,
    InstalacionService,
    ImpresionService,
  ],
})
export class AppModule {}

export function configurarApp(app: INestApplication): void {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
}
