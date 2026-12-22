import { Controller, Get, Header, INestApplication, Module, OnApplicationShutdown } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { JwtService } from '@nestjs/jwt';
import cors from 'cors';
import helmet from 'helmet';
import Redis from 'ioredis';
import { cargarConfig } from './config';
import { Cortes } from './corte';
import { limites, registro, tamano, token } from './intermediarios';
import { Contador, crearRedis } from './limite';
import { proxy } from './proxy';

/** Solo dice que el gateway está vivo: ni Redis ni los servicios lo tumban. */
@Controller('health')
class HealthController {
  @Get()
  estado() {
    return { status: 'ok' };
  }
}

/**
 * Configuración pública de presentación que panel y app leen al arrancar. Va sin
 * token: no debe llevar nada más que este booleano.
 */
@Controller('api/config')
class ConfigPublicaController {
  private readonly mostrarEtiquetaSimulado = cargarConfig().mostrarEtiquetaSimulado;

  @Get()
  @Header('Cache-Control', 'no-cache')
  leer() {
    return { mostrarEtiquetaSimulado: this.mostrarEtiquetaSimulado };
  }
}

/**
 * Configuración de la app móvil (versión mínima, mantenimiento, El Niño, contacto). Pública y
 * sin token: la app la lee antes de entrar. No lleva nada por persona.
 */
@Controller('api/config/movil')
class ConfigMovilController {
  private readonly movil = cargarConfig().movil;

  @Get()
  @Header('Cache-Control', 'no-cache')
  leer() {
    return this.movil;
  }
}

class CierreRedis implements OnApplicationShutdown {
  constructor(private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}

@Module({ controllers: [HealthController, ConfigPublicaController, ConfigMovilController] })
class AppModule {}

export async function crearApp(): Promise<INestApplication> {
  const config = cargarConfig();
  const redis = await crearRedis(config);
  const app = await NestFactory.create<NestExpressApplication>(
    { module: AppModule, providers: [{ provide: CierreRedis, useValue: new CierreRedis(redis) }] },
    // El cuerpo no se lee aquí: pasa tal cual al servicio
    { bodyParser: false, abortOnError: false },
  );
  const jwt = new JwtService({ secret: config.jwtSecret, verifyOptions: { algorithms: ['HS256'] } });

  // Con 0 (por defecto) req.ip es quien se conecta y X-Forwarded-For se ignora
  app.set('trust proxy', config.saltosProxy);
  app.use(registro());
  app.use(helmet());
  app.use(cors({ origin: config.corsOrigins, exposedHeaders: ['X-Total-Count', 'X-Correlation-Id'], maxAge: 600 }));
  app.use(...limites(config, new Contador(redis)), token(jwt, new Cortes(redis)), tamano(config.maxBodyBytes), proxy(config));
  app.enableShutdownHooks();
  return app;
}
