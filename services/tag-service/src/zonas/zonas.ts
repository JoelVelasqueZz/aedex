import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Injectable,
  NotFoundException,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { DataSource, QueryRunner } from 'typeorm';
import { ESCRITURA, LECTURA, Roles } from '../auth/roles';
import { enTransaccion, esDuplicado, filas } from '../db';
import { EventosService } from '../eventos/eventos.service';
import { EsPoligono, Poligono, aTexto } from '../geo';

export class CrearZonaDto {
  @Matches(/^[a-z0-9-]{1,64}$/, { message: 'id solo admite minúsculas, números y guiones (máx. 64)' })
  id: string;

  @IsString() @Length(1, 120)
  nombre: string;

  @IsString() @Length(1, 120)
  parroquia: string;

  @EsPoligono()
  geom: Poligono;
}

export class ActualizarZonaDto {
  @IsOptional() @IsString() @Length(1, 120)
  nombre?: string;

  @IsOptional() @IsString() @Length(1, 120)
  parroquia?: string;

  @IsOptional() @EsPoligono()
  geom?: Poligono;
}

const COLUMNAS = `id, nombre, parroquia, ST_AsGeoJSON(geom)::json AS geom, creado_en, actualizado_en`;
const GEOM = `ST_SetSRID(ST_GeomFromGeoJSON($1), 4326)`;

@Injectable()
export class ZonasService {
  constructor(
    @InjectDataSource() private readonly ds: DataSource,
    private readonly eventos: EventosService,
  ) {}

  listar() {
    return enTransaccion(this.ds, (q) => filas(q, `SELECT ${COLUMNAS} FROM zona ORDER BY id`));
  }

  async obtener(id: string) {
    const [zona] = await enTransaccion(this.ds, (q) => filas(q, `SELECT ${COLUMNAS} FROM zona WHERE id = $1`, [id]));
    if (!zona) throw new NotFoundException('La zona no existe');
    return zona;
  }

  async crear(dto: CrearZonaDto) {
    const zona = await enTransaccion(this.ds, async (q) => {
      const geom = await this.poligonoValido(q, dto.geom);
      try {
        const [z] = await filas(
          q,
          `INSERT INTO zona (id, nombre, parroquia, geom) VALUES ($2, $3, $4, ${GEOM}) RETURNING ${COLUMNAS}`,
          [geom, dto.id, dto.nombre, dto.parroquia],
        );
        return z;
      } catch (e) {
        if (esDuplicado(e)) throw new ConflictException('La zona ya existe');
        throw e;
      }
    });
    await this.eventos.zonaActualizada(zona);
    return zona;
  }

  async actualizar(id: string, dto: ActualizarZonaDto) {
    const zona = await enTransaccion(this.ds, async (q) => {
      const geom = dto.geom ? await this.poligonoValido(q, dto.geom) : null;
      const [z] = await filas(
        q,
        `UPDATE zona SET nombre = COALESCE($3, nombre), parroquia = COALESCE($4, parroquia),
                geom = COALESCE(${GEOM.replace('$1', '$1::text')}, geom), actualizado_en = now()
          WHERE id = $2 RETURNING ${COLUMNAS}`,
        [geom, id, dto.nombre ?? null, dto.parroquia ?? null],
      );
      if (!z) throw new NotFoundException('La zona no existe');
      return z;
    });
    await this.eventos.zonaActualizada(zona);
    return zona;
  }

  /** Comprueba con PostGIS que el polígono sea válido (sin autointersecciones). */
  private async poligonoValido(q: QueryRunner, poligono: Poligono): Promise<string> {
    const geom = aTexto(poligono);
    const [r] = await filas<{ valido: boolean; motivo: string }>(
      q,
      `SELECT ST_IsValid(g) AS valido, ST_IsValidReason(g) AS motivo FROM (SELECT ${GEOM} AS g) s`,
      [geom],
    );
    if (!r.valido) throw new BadRequestException(`Polígono inválido: ${r.motivo}`);
    return geom;
  }
}

@Controller('api/zonas')
@Roles(...LECTURA)
export class ZonasController {
  constructor(private readonly zonas: ZonasService) {}

  @Get()
  listar() {
    return this.zonas.listar();
  }

  @Get(':id')
  obtener(@Param('id') id: string) {
    return this.zonas.obtener(id);
  }

  @Post()
  @Roles(...ESCRITURA)
  crear(@Body() dto: CrearZonaDto) {
    return this.zonas.crear(dto);
  }

  @Patch(':id')
  @Roles(...ESCRITURA)
  actualizar(@Param('id') id: string, @Body() dto: ActualizarZonaDto) {
    return this.zonas.actualizar(id, dto);
  }
}
