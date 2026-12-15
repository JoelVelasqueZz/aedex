import { Controller, Get, Inject, OnApplicationShutdown, ServiceUnavailableException } from '@nestjs/common';
import Redis from 'ioredis';
import { Publico } from './auth/roles';
import { CONFIG, Config } from './config';
import { BaseDatos } from './mongo/base-datos';
import { crearRedis } from './redis';

@Controller('health')
@Publico()
export class HealthController implements OnApplicationShutdown {
  private readonly redis: Redis;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) config: Config,
  ) {
    this.redis = crearRedis(config, 'health');
  }

  @Get()
  async estado() {
    try {
      await Promise.all([this.bd.db.command({ ping: 1 }), this.redis.ping()]);
    } catch {
      throw new ServiceUnavailableException('MongoDB o Redis no responden');
    }
    return { status: 'ok' };
  }

  async onApplicationShutdown(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }
}
