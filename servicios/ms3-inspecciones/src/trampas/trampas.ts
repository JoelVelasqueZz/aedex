import { Controller, Get, Injectable, Query } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsIn, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Max, Min } from 'class-validator';
import { LECTURA, Roles } from '../auth/roles';
import { ESTADOS, TIPOS, Trampa } from '../dominio';
import { BaseDatos } from '../mongo/base-datos';

export class FiltrosTrampaDto {
  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(TIPOS)
  tipo?: string;

  @IsOptional() @IsIn(ESTADOS)
  estado?: string;
}

export class CercanasDto {
  @Type(() => Number) @IsLongitude()
  lng: number;

  @Type(() => Number) @IsLatitude()
  lat: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5000)
  radio?: number;
}

const salida = ({ _id, nombre, tipo, estado, zona_id, ubicacion }: Trampa) => ({
  objeto_id: _id,
  nombre,
  tipo,
  estado,
  zona_id,
  ubicacion,
});

@Injectable()
export class TrampasService {
  constructor(private readonly bd: BaseDatos) {}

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
    };
    const lista = await this.trampas.find(filtro).sort({ zona_id: 1, _id: 1 }).limit(500).toArray();
    return lista.map(salida);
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

  @Get('zonas')
  zonas() {
    return this.trampas.zonas();
  }

  @Get('cercanas')
  cercanas(@Query() consulta: CercanasDto) {
    return this.trampas.cercanas(consulta);
  }
}
