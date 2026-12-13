import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { DataSource, QueryRunner } from 'typeorm';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { enTransaccion, filas } from '../db';
import { EventosService } from '../eventos/eventos.service';
import { EsPunto, Punto, aTexto } from '../geo';

export const TIPOS = ['OVITRAMPA', 'PUNTO_CRITICO', 'VIVIENDA'];
export const ESTADOS = ['ACTIVO', 'INACTIVO', 'RETIRADO'];

export class CrearObjetoDto {
  @IsIn(TIPOS)
  tipo: string;

  @IsString() @Length(1, 120)
  nombre: string;

  @EsPunto()
  ubicacion: Punto;

  /** Si falta, se toma la zona que contiene la ubicación. */
  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(ESTADOS)
  estado?: string;
}

export class ActualizarObjetoDto {
  @IsOptional() @IsString() @Length(1, 120)
  nombre?: string;

  @IsOptional() @EsPunto()
  ubicacion?: Punto;

  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(ESTADOS)
  estado?: string;
}

export class FiltrosObjetoDto {
  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(TIPOS)
  tipo?: string;

  @IsOptional() @IsIn(ESTADOS)
  estado?: string;
}

export const COLUMNAS_OBJETO =
  'id, tipo, nombre, zona_id, estado, ST_AsGeoJSON(ubicacion)::json AS ubicacion, creado_en, actualizado_en';
const PUNTO = (n: number) => `ST_SetSRID(ST_GeomFromGeoJSON($${n}), 4326)`;

@Injectable()
export class ObjetosService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly eventos: EventosService,
  ) {}

  listar(f: FiltrosObjetoDto) {
    return enTransaccion(this.ds, (q) =>
      filas(
        q,
        `SELECT ${COLUMNAS_OBJETO} FROM objeto_campo
          WHERE ($1::text IS NULL OR zona_id = $1) AND ($2::text IS NULL OR tipo = $2)
            AND ($3::text IS NULL OR estado = $3)
          ORDER BY creado_en`,
        [f.zona_id ?? null, f.tipo ?? null, f.estado ?? null],
      ),
    );
  }

  async obtener(id: string) {
    const [o] = await enTransaccion(this.ds, (q) =>
      filas(q, `SELECT ${COLUMNAS_OBJETO} FROM objeto_campo WHERE id = $1`, [id]),
    );
    if (!o) throw new NotFoundException('El objeto no existe');
    return o;
  }

  async crear(dto: CrearObjetoDto) {
    const objeto = await enTransaccion(this.ds, async (q) => {
      const punto = aTexto(dto.ubicacion);
      const zona = await this.zonaPara(q, punto, dto.zona_id);
      const [o] = await filas(
        q,
        `INSERT INTO objeto_campo (tipo, nombre, zona_id, ubicacion, estado)
         VALUES ($1, $2, $3, ${PUNTO(4)}, $5) RETURNING ${COLUMNAS_OBJETO}`,
        [dto.tipo, dto.nombre, zona, punto, dto.estado ?? 'ACTIVO'],
      );
      return o;
    });
    await this.eventos.objetoRegistrado(objeto);
    return objeto;
  }

  async actualizar(id: string, dto: ActualizarObjetoDto) {
    const objeto = await enTransaccion(this.ds, async (q) => {
      const [actual] = await filas(
        q,
        `SELECT estado, zona_id, ST_AsGeoJSON(ubicacion) AS ubicacion FROM objeto_campo WHERE id = $1 FOR UPDATE`,
        [id],
      );
      if (!actual) throw new NotFoundException('El objeto no existe');
      if (actual.estado === 'RETIRADO') throw new ConflictException('Un objeto retirado no se puede modificar');

      const punto = dto.ubicacion ? aTexto(dto.ubicacion) : actual.ubicacion;
      const zona =
        dto.zona_id || dto.ubicacion ? await this.zonaPara(q, punto, dto.zona_id) : actual.zona_id;
      const [o] = await filas(
        q,
        `UPDATE objeto_campo SET nombre = COALESCE($2, nombre), estado = COALESCE($3, estado),
                zona_id = $4, ubicacion = ${PUNTO(5)}, actualizado_en = now()
          WHERE id = $1 RETURNING ${COLUMNAS_OBJETO}`,
        [id, dto.nombre ?? null, dto.estado ?? null, zona, punto],
      );
      return o;
    });
    await this.eventos.objetoRegistrado(objeto);
    return objeto;
  }

  /** La ubicación debe caer dentro de la zona; si no se indica, PostGIS la busca. */
  private async zonaPara(q: QueryRunner, punto: string, zonaId?: string): Promise<string> {
    if (zonaId) {
      const [r] = await filas(q, `SELECT ST_Covers(geom, ${PUNTO(2)}) AS dentro FROM zona WHERE id = $1`, [
        zonaId,
        punto,
      ]);
      if (!r) throw new BadRequestException('La zona no existe');
      if (!r.dentro) throw new BadRequestException('La ubicación está fuera de la zona indicada');
      return zonaId;
    }
    const [r] = await filas(
      q,
      `SELECT id FROM zona WHERE ST_Covers(geom, ${PUNTO(1)}) ORDER BY ST_Area(geom) LIMIT 1`,
      [punto],
    );
    if (!r) throw new BadRequestException('La ubicación no cae en ninguna zona registrada');
    return r.id;
  }
}

@Controller('api/objetos')
@Roles(...LECTURA)
export class ObjetosController {
  constructor(private readonly objetos: ObjetosService) {}

  @Get()
  listar(@Query() filtros: FiltrosObjetoDto) {
    return this.objetos.listar(filtros);
  }

  @Get(':id')
  obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.objetos.obtener(id);
  }

  @Post()
  @Roles(...ESCRITURA)
  crear(@Body() dto: CrearObjetoDto) {
    return this.objetos.crear(dto);
  }

  /** Para "borrar" un objeto se pasa a estado RETIRADO. */
  @Patch(':id')
  @Roles(...ESCRITURA)
  actualizar(@Param('id', ParseUUIDPipe) id: string, @Body() dto: ActualizarObjetoDto) {
    return this.objetos.actualizar(id, dto);
  }
}
