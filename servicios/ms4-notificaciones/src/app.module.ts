import { INestApplication, Module, ValidationPipe } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { AlertasService } from './alertas/alertas.service';
import { ConsumidorInspecciones } from './alertas/consumidor';
import { Difusion } from './alertas/difusion';
import { NotificacionesController } from './alertas/notificaciones.controller';
import { JwtRolesGuard } from './auth/jwt-roles.guard';
import { CONFIG, Config, cargarConfig } from './config';
import { HealthController } from './health';
import { BaseDatos } from './mongo';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: cargarConfig().jwtSecret,
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [HealthController, NotificacionesController],
  providers: [
    { provide: CONFIG, useFactory: () => cargarConfig() },
    { provide: BaseDatos, useFactory: (c: Config) => BaseDatos.conectar(c), inject: [CONFIG] },
    { provide: APP_GUARD, useClass: JwtRolesGuard },
    AlertasService,
    ConsumidorInspecciones,
    Difusion,
  ],
})
export class AppModule {}

export function configurarApp(app: INestApplication): void {
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  app.enableShutdownHooks();
}
