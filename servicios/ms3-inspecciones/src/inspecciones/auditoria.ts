import { Injectable, Logger } from '@nestjs/common';
import { Auditoria } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';

@Injectable()
export class AuditoriaService {
  private readonly log = new Logger(AuditoriaService.name);

  constructor(private readonly bd: BaseDatos) {}

  /** Un fallo al auditar no tumba la operación auditada. */
  async registrar(entrada: Omit<Auditoria, 'creado_en'>): Promise<void> {
    try {
      await this.bd.db
        .collection<Auditoria>('auditoria')
        .insertOne({ creado_en: new Date(), ...entrada }, { ignoreUndefined: true });
    } catch (e) {
      this.log.error(`No se pudo auditar ${entrada.accion}: ${(e as Error).message}`);
    }
  }
}
