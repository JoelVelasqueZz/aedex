import { Logger } from '@nestjs/common';
import { Config } from '../config';
import { CachePublica } from './cache';

describe('caché pública sin Redis', () => {
  it('responde con el cálculo, avisa una sola vez y comparte las peticiones simultáneas', async () => {
    const aviso = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    // En el puerto 1 no escucha nadie
    const cache = new CachePublica({ redis: { host: '127.0.0.1', port: 1 } } as Config);
    const calcular = jest.fn(async () => ({ hola: 1 }));
    try {
      expect(await Promise.all([cache.obtener('k', 60, calcular), cache.obtener('k', 60, calcular)])).toEqual([{ hola: 1 }, { hola: 1 }]);
      expect(calcular).toHaveBeenCalledTimes(1);
      expect(await cache.obtener('k', 60, calcular)).toEqual({ hola: 1 });
      expect(calcular).toHaveBeenCalledTimes(2);
      expect(aviso).toHaveBeenCalledTimes(1);
      await expect(cache.obtener('k', 60, async () => { throw new Error('mongo'); })).rejects.toThrow('mongo');
    } finally {
      cache.onModuleDestroy();
      aviso.mockRestore();
    }
  });
});
