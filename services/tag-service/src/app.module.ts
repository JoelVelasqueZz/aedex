import { Controller, Get, INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { InjectDataSource, TypeOrmModule } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { JwtRolesGuard } from './auth/jwt-roles.guard';
import { Publico } from './auth/roles';
import { CONFIG, cargarConfig } from './config';
import { EtiquetasController, EtiquetasService } from './etiquetas/etiquetas';
import { FirmaService } from './etiquetas/firma.service';
import { EventosService } from './eventos/eventos.service';
import { Inicial1765600000000 } from './migraciones/1765600000000-Inicial';
import { ObjetosController, ObjetosService } from './objetos/objetos';
import { ZonasController, ZonasService } from './zonas/zonas';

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
          migrations: [Inicial1765600000000],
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
  controllers: [HealthController, ZonasController, ObjetosController, EtiquetasController],
  providers: [
    { provide: CONFIG, useFactory: () => cargarConfig() },
    { provide: APP_GUARD, useClass: JwtRolesGuard },
    EventosService,
    FirmaService,
    ZonasService,
    ObjetosService,
    EtiquetasService,
  ],
})
export class AppModule {}

export function configurarApp(app: INestApplication): void {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
}
