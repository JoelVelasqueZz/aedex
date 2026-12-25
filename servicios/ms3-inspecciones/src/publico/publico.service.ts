import { Injectable } from '@nestjs/common';
import { BaseDatos } from '../mongo/base-datos';
import { OFICIALES, Parroquia } from '../parroquias/carga';
import { ParroquiasService } from '../parroquias/parroquias.service';
import { restar, semanaDe } from '../semana';
import { CachePublica } from './cache';
import { MINIMO_LEIDAS, publicar } from './niveles';

const SEMANAS = 4;
const TTL_MAPA_S = 600;
const TTL_CONTORNOS_S = 3600;
const DIA = 86_400_000;
/** Día de Ecuador en que cae un instante. */
const dia = (ms: number) => new Date(ms - 5 * 3_600_000).toISOString().slice(0, 10);
/** Cuatro decimales, unos 11 m: sobra para dibujar la provincia y pesa menos. */
const redondear = (_: string, v: unknown) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);

/** Lo que ve cualquiera sin sesión. Solo agregados: ni cifras, ni puntos, ni reportes, ni personas. */
@Injectable()
export class PublicoService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly parroquias: ParroquiasService,
    private readonly cache: CachePublica,
  ) {}

  /** Niveles de las 4 últimas semanas cerradas: cambian una vez por semana y no se pueden comparar día a día. */
  mapa(ahora = new Date()) {
    const actual = semanaDe(ahora);
    const [desde, hasta] = [restar(actual, SEMANAS).desde, actual.desde];
    return this.cache.obtener(`cache:publico:mapa:${restar(actual, 1).id}`, TTL_MAPA_S, async () => {
      const [resumen, lista] = await Promise.all([this.parroquias.resumen({ desde, hasta }), this.parroquias.listar()]);
      return {
        // Las inspecciones son de demostración: quien lo muestre debe decirlo
        origen: 'SIMULADO' as const,
        desde: dia(desde.getTime()),
        hasta: dia(hasta.getTime() - DIA),
        minimo: MINIMO_LEIDAS,
        ...publicar(resumen, new Map(lista.parroquias.map((p) => [p.codigo, p.nombre]))),
      };
    });
  }

  /** Los límites oficiales, que son públicos (CONALI). Sin las urbanas, cuya fuente no declara licencia. */
  contornos() {
    return this.cache.obtener('cache:publico:contornos', TTL_CONTORNOS_S, async () => {
      const lista = await this.bd.db
        .collection<Parroquia>(OFICIALES)
        .find({}, { projection: { nombre: 1, canton: 1, geometria_mapa: 1, fuente: 1, licencia: 1 } })
        .sort({ canton: 1, _id: 1 })
        .toArray();
      const salida = {
        fuente: lista[0]?.fuente ?? null,
        licencia: lista[0]?.licencia ?? null,
        parroquias: lista.map((p) => ({ id: p._id, nombre: p.nombre, canton: p.canton, poligonos: p.geometria_mapa.coordinates })),
      };
      return JSON.parse(JSON.stringify(salida, redondear)) as typeof salida;
    });
  }
}
