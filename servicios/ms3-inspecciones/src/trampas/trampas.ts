import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Matches, Max, Min } from 'class-validator';
import { LECTURA, Roles } from '../auth/roles';
import { ESTADOS, TIPOS, Trampa } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';
import { CODIGO_PARROQUIA, ParroquiasService } from '../parroquias/parroquias.service';

export class FiltrosTrampaDto {
  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(TIPOS)
  tipo?: string;

  @IsOptional() @IsIn(ESTADOS)
  estado?: string;

  /** Oficial, o `u…` para una parroquia urbana. */
  @IsOptional() @Matches(CODIGO_PARROQUIA)
  parroquia?: string;
}

export class CercanasDto {
  @Type(() => Number) @IsLongitude()
  lng: number;

  @Type(() => Number) @IsLatitude()
  lat: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5000)
  radio?: number;
}

const salida = ({ _id, nombre, tipo, estado, zona_id, ubicacion, parroquia_id, urbana_id }: Trampa) => ({
  objeto_id: _id,
  nombre,
  tipo,
  estado,
  zona_id,
  ubicacion,
  ...(parroquia_id && { parroquia_id }),
  ...(urbana_id && { urbana_id }),
});

@Injectable()
export class TrampasService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly parroquias: ParroquiasService = new ParroquiasService(bd),
  ) {}

  private get trampas() {
    return this.bd.db.collection<Trampa>('trampas');
  }

  buscar(id: string): Promise<Trampa | null> {
    return this.trampas.findOne({ _id: id });
  }

  async listar(f: FiltrosTrampaDto) {
    const filtro = {
      estado: f.estado ?? 'ACTIVO',
      ...(f.zona_id && { zona_id: f.zona_id }),
      ...(f.tipo && { tipo: f.tipo }),
      ...(f.parroquia && this.parroquias.condicion(f.parroquia)),
    };
    const lista = await this.trampas.find(filtro).sort({ zona_id: 1, _id: 1 }).limit(500).toArray();
    return lista.map(salida);
  }

  /**
   * Fecha de la última lectura de cada ovitrampa activa, la más antigua primero (las que nunca se
   * leyeron, al principio). Sin autor ni resultado: solo cuándo. Lo usa «Sin lectura» en la app.
   */
  async ultimasLecturas() {
    const activas = await this.trampas
      .find({ estado: 'ACTIVO', tipo: 'OVITRAMPA' }, { projection: { nombre: 1, zona_id: 1, instalada_en: 1 } })
      .toArray();
    // Ordenado por el índice (objeto_id, timestamp): un recorrido por ovitrampa, no por inspección
    const ultimas = await this.bd.db
      .collection('inspecciones')
      .aggregate<{ _id: string; ultima: Date }>([
        { $match: { tipo: 'OVITRAMPA' } },
        { $sort: { objeto_id: 1, timestamp: -1 } },
        { $group: { _id: '$objeto_id', ultima: { $first: '$timestamp' } } },
      ])
      .toArray();
    const por = new Map(ultimas.map((u) => [u._id, u.ultima]));
    return activas
      .map((t) => ({
        objeto_id: t._id,
        nombre: t.nombre ?? null,
        zona_id: t.zona_id,
        ultima_lectura: por.get(t._id)?.toISOString() ?? null,
        ...(t.instalada_en && { instalada_en: t.instalada_en.toISOString() }),
      }))
      .sort((a, b) => (a.ultima_lectura ?? '').localeCompare(b.ultima_lectura ?? '') || a.objeto_id.localeCompare(b.objeto_id));
  }

  async zonas(): Promise<string[]> {
    return (await this.trampas.distinct('zona_id', { estado: 'ACTIVO' })).sort();
  }

  async cercanas({ lng, lat, radio = 200 }: CercanasDto) {
    const lista = await this.trampas
      .find({
        estado: 'ACTIVO',
        ubicacion: { $near: { $geometry: { type: 'Point', coordinates: [lng, lat] }, $maxDistance: radio } },
      })
      .limit(50)
      .toArray();
    return lista.map(salida);
  }

  /** Distancia en metros entre la trampa y un punto, calculada por MongoDB. */
  async distancia(objetoId: string, lng: number, lat: number): Promise<number> {
    const [r] = await this.trampas
      .aggregate<{ d: number }>([
        {
          $geoNear: {
            near: { type: 'Point', coordinates: [lng, lat] },
            distanceField: 'd',
            spherical: true,
            query: { _id: objetoId },
          },
        },
      ])
      .toArray();
    return r.d;
  }
}

@Controller('api/trampas')
@Roles(...LECTURA)
export class TrampasController {
  constructor(private readonly trampas: TrampasService) {}

  @Get()
  listar(@Query() filtros: FiltrosTrampaDto) {
    return this.trampas.listar(filtros);
  }

  @Get('ultimas-lecturas')
  ultimas() {
    return this.trampas.ultimasLecturas();
  }

  @Get('zonas')
  zonas() {
    return this.trampas.zonas();
  }

  @Get('cercanas')
  cercanas(@Query() consulta: CercanasDto) {
    return this.trampas.cercanas(consulta);
  }
}
