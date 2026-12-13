import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { CONFIG, Config } from '../config';

/** Única llamada REST entre servicios: confirmar la firma con tag-service. */
@Injectable()
export class VerificadorEtiquetas {
  private readonly log = new Logger(VerificadorEtiquetas.name);

  constructor(@Inject(CONFIG) private readonly config: Config) {}

  /** `autorizacion` es el Bearer del técnico: verificar exige un rol de lectura. */
  async esValida(objetoId: string, firma: string, autorizacion: string): Promise<boolean> {
    try {
      const res = await fetch(`${this.config.tagServiceUrl}/api/etiquetas/verificar`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: autorizacion },
        body: JSON.stringify({ objeto_id: objetoId, firma }),
        signal: AbortSignal.timeout(3000),
      });
      if (!res.ok) throw new Error(`respondió ${res.status}`);
      return ((await res.json()) as { valida: boolean }).valida === true;
    } catch (e) {
      this.log.warn(`tag-service: ${(e as Error).message}`);
      throw new ServiceUnavailableException('No se pudo verificar la etiqueta; reintente más tarde');
    }
  }
}
