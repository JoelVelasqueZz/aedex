import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { CONFIG, Config } from '../config';

/** Margen para que la URL quepa holgada en una NTAG213 (144 bytes). */
export const LARGO_MAXIMO_URL = 100;

/**
 * Firma HMAC-SHA256 del UUID del objeto en base64url (43 caracteres).
 * La URL grabada en el NFC y en el QR es BASE/{uuid}?s={firma}.
 */
@Injectable()
export class FirmaService {
  private readonly base: string;
  private readonly secreto: Buffer;

  constructor(@Inject(CONFIG) config: Pick<Config, 'hmacSecret' | 'baseUrl'>) {
    this.secreto = Buffer.from(config.hmacSecret, 'utf8');
    this.base = config.baseUrl.replace(/\/+$/, '');
    const largo = this.url('00000000-0000-0000-0000-000000000000').length;
    if (largo > LARGO_MAXIMO_URL) {
      throw new Error(`TAG_BASE_URL es demasiado larga: la URL a grabar tendría ${largo} caracteres (máximo ${LARGO_MAXIMO_URL})`);
    }
  }

  firmar(objetoId: string): string {
    return createHmac('sha256', this.secreto).update(objetoId.toLowerCase()).digest('base64url');
  }

  verificar(objetoId: string, firma: string): boolean {
    const esperada = Buffer.from(this.firmar(objetoId));
    const recibida = Buffer.from(firma);
    return esperada.length === recibida.length && timingSafeEqual(esperada, recibida);
  }

  url(objetoId: string): string {
    return `${this.base}/${objetoId.toLowerCase()}?s=${this.firmar(objetoId)}`;
  }
}
