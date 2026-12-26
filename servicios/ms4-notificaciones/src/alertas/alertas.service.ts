import { Inject, Injectable, OnModuleDestroy } from '@nestjs/common';
import Redis from 'ioredis';
import { Filter, ObjectId } from 'mongodb';
import { CONFIG, Config } from '../config';
import { Alerta, BaseDatos } from '../mongo';
import { crearRedis } from '../redis';
import { FiltrosAlertasDto } from './dto';
import { finDeReincidencia, Inspeccion, REGLA_ZONA, reglaDe, semanaIso, VENTANA_MS } from './reglas';
import { vista } from './vista';

export const CANAL_ALERTAS = 'alertas';
export const STREAM_ALERTAS = 'eventos:alertas';

type Nueva = Omit<Alerta, '_id' | 'creada_en' | 'publicada'>;

/**
 * La de un dato de demostración nace unos minutos después de su visita, como si hubiera llegado entonces:
 * si no, meses de historia tendrían la hora de la siembra. Nunca en el futuro.
 */
export function momentoDeAlerta({ lote, inspeccion_id, ocurrida_en }: Pick<Nueva, 'lote' | 'inspeccion_id' | 'ocurrida_en'>, ahora: Date): Date {
  if (!lote) return ahora;
  const segundos = 60 + (parseInt(inspeccion_id.slice(0, 4), 16) % 240);
  return new Date(Math.min(ocurrida_en.getTime() + segundos * 1000, ahora.getTime()));
}

const esDuplicado = (e: unknown) => (e as { code?: number }).code === 11000;

@Injectable()
export class AlertasService implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(
    private readonly bd: BaseDatos,
    @Inject(CONFIG) private readonly config: Config,
  ) {
    this.redis = crearRedis(config, 'alertas');
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit().catch(() => undefined);
  }

  /** Aplica las reglas. Repetir el mismo evento no crea nada nuevo. */
  async procesar(i: Inspeccion): Promise<void> {
    const regla = reglaDe(i, this.config.umbrales);
    if (!regla) return;
    const { inspeccion_id, objeto_id, zona_id, huevos, ocurrida_en, lote } = i;
    await this.registrar(
      { inspeccion_id, regla: regla.regla },
      { ...regla, inspeccion_id, objeto_id, zona_id, huevos, ocurrida_en, ...(lote && { lote }) },
    );
    if (i.tipo === 'OVITRAMPA') await this.revisarZona(i);
  }

  async borrarLote(lote: string): Promise<void> {
    await this.bd.alertas.deleteMany({ lote });
    await this.bd.positivas.deleteMany({ lote });
  }

  private async revisarZona({ inspeccion_id, objeto_id, zona_id, ocurrida_en: t, lote }: Inspeccion): Promise<void> {
    await this.bd.positivas.updateOne(
      { _id: inspeccion_id },
      { $setOnInsert: { zona_id, objeto_id, ocurrida_en: t, ...(lote && { lote }) } },
      { upsert: true },
    );
    const positivas = await this.bd.positivas
      .find({
        zona_id,
        ocurrida_en: { $gt: new Date(t.getTime() - VENTANA_MS), $lt: new Date(t.getTime() + VENTANA_MS) },
      })
      .toArray();
    const ventana = finDeReincidencia(positivas, t, this.config.reincidenciaMinimo);
    if (!ventana) return;
    const semana = semanaIso(ventana.fin);
    // Si alguna lectura de la ventana es de demostración, la alerta de zona también
    const loteDeZona = lote ?? positivas.find((p) => p.lote)?.lote;
    await this.registrar(
      { zona_id, semana, regla: REGLA_ZONA },
      {
        regla: REGLA_ZONA,
        severidad: 'CRITICA',
        zona_id,
        semana,
        ovitrampas: ventana.ovitrampas,
        inspeccion_id,
        ocurrida_en: ventana.fin,
        ...(loteDeZona && { lote: loteDeZona }),
      },
    );
  }

  /** Inserta si no existe y anuncia lo que aún no se haya anunciado (al menos una vez). */
  private async registrar(clave: Filter<Alerta>, datos: Nueva): Promise<void> {
    try {
      await this.bd.alertas.insertOne({ _id: new ObjectId(), ...datos, creada_en: momentoDeAlerta(datos, new Date()), publicada: false });
    } catch (e) {
      if (!esDuplicado(e)) throw e;
    }
    const alerta = await this.bd.alertas.findOne(clave);
    if (!alerta || alerta.publicada) return;
    const publica = vista(alerta);
    await this.redis.publish(CANAL_ALERTAS, JSON.stringify(publica));
    const evento = {
      evento: 'alert.raised',
      alerta_id: publica.id,
      regla: publica.regla,
      severidad: publica.severidad,
      zona_id: publica.zona_id,
      timestamp: publica.creada_en,
    };
    await this.redis.xadd(STREAM_ALERTAS, 'MAXLEN', '~', '10000', '*', ...Object.entries(evento).flat());
    await this.bd.alertas.updateOne({ _id: alerta._id }, { $set: { publicada: true } });
  }

  async listar({ severidad, zona_id, pagina = 1, tamano = 20 }: FiltrosAlertasDto) {
    const zonas = zona_id?.split(',').filter(Boolean);
    const filtro: Filter<Alerta> = {
      ...(severidad && { severidad }),
      ...(zonas?.length && { zona_id: zonas.length === 1 ? zonas[0] : { $in: zonas } }),
    };
    const [lista, total] = await Promise.all([
      this.bd.alertas
        .find(filtro)
        .sort({ creada_en: -1, _id: -1 })
        .skip((pagina - 1) * tamano)
        .limit(tamano)
        .toArray(),
      this.bd.alertas.countDocuments(filtro),
    ]);
    return { items: lista.map(vista), pagina, tamano, total };
  }

  /** Lo creado después de `id`, para reponer lo que un cliente SSE se perdió. */
  async posteriores(id: string) {
    if (!ObjectId.isValid(id)) return [];
    const lista = await this.bd.alertas.find({ _id: { $gt: new ObjectId(id) } }).sort({ _id: 1 }).limit(100).toArray();
    return lista.map(vista);
  }
}
