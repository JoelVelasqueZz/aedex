import { BadRequestException, Controller, Get, Param, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsISO8601, IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { ESCRITURA, Roles } from '../auth/roles';
import { envolver } from './geojson';
import { GeolabService, Periodo } from './geolab.service';
import { CAPAS, Capa } from './modelo';

export class PuntoDto {
  @Type(() => Number) @IsLongitude()
  lng: number;

  @Type(() => Number) @IsLatitude()
  lat: number;
}

export class OvitrampasCercanasDto extends PuntoDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(25)
  limite?: number;

  @IsOptional() @Type(() => Number) @IsNumber() @Min(1) @Max(5000)
  radio?: number;
}

export class IntervencionDto {
  /** Radio de intervención en metros alrededor del foco. */
  @Type(() => Number) @IsNumber() @Min(1) @Max(1000)
  radio: number = 200;
}

export class IntervencionCantonDto extends IntervencionDto {
  /** Solo los focos de ese cantón. */
  @IsOptional() @IsString() @MaxLength(40)
  canton?: string;
}

/** Periodo opcional sobre la fecha de los focos. */
export class PeriodoDto {
  @IsOptional() @IsISO8601({ strict: true })
  desde?: string;

  @IsOptional() @IsISO8601({ strict: true })
  hasta?: string;
}

export class GeojsonDto extends PeriodoDto {
  @Transform(({ value }) => String(value).split(','))
  @IsIn(CAPAS, { each: true })
  capas: Capa[] = [...CAPAS];

  /** Filtra viviendas, ovitrampas y focos; la capa de barrios va siempre completa. */
  @IsOptional() @Matches(/^[a-z0-9-]{1,40}$/)
  barrio?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  huevos_min?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(0)
  huevos_max?: number;
}

function periodo({ desde, hasta }: PeriodoDto): Periodo {
  const p = { desde: desde ? new Date(desde) : undefined, hasta: hasta ? new Date(hasta) : undefined };
  if (p.desde && p.hasta && p.desde > p.hasta) throw new BadRequestException('desde no puede ser posterior a hasta');
  return p;
}

/** Solo lectura, para SUPERVISOR y ADMIN. Datos SIMULADOS de la base vectortrack_geolab. */
@Controller('api/geolab')
@Roles(...ESCRITURA)
export class GeolabController {
  constructor(private readonly geolab: GeolabService) {}

  @Get('ovitrampas/cercanas')
  async cercanas(@Query() { lng, lat, limite, radio }: OvitrampasCercanasDto) {
    return envolver(await this.geolab.ovitrampasCercanas(lng, lat, limite, radio));
  }

  @Get('focos/:id/viviendas')
  async viviendasDeFoco(@Param('id') id: string, @Query() { radio }: IntervencionDto) {
    return envolver(await this.geolab.viviendasDeFoco(id, radio));
  }

  @Get('intervencion')
  async intervencion(@Query() { radio, canton }: IntervencionCantonDto) {
    return envolver(await this.geolab.intervencion(radio, canton));
  }

  /** Acciones de control simuladas, de la más antigua a la más reciente. */
  @Get('intervenciones')
  async intervenciones(@Query() consulta: PeriodoDto) {
    return envolver(await this.geolab.intervenciones(periodo(consulta)));
  }

  @Get('barrios/densidad')
  async densidad(@Query() consulta: PeriodoDto) {
    return envolver(await this.geolab.densidad(periodo(consulta)));
  }

  @Get('barrios/en-punto')
  async barrioEnPunto(@Query() { lng, lat }: PuntoDto) {
    return envolver(await this.geolab.barrioEnPunto(lng, lat));
  }

  @Get('geojson')
  geojson(@Query() consulta: GeojsonDto) {
    const { capas, barrio, huevos_min: huevosMin, huevos_max: huevosMax } = consulta;
    if (huevosMin !== undefined && huevosMax !== undefined && huevosMin > huevosMax) {
      throw new BadRequestException('huevos_min no puede ser mayor que huevos_max');
    }
    return this.geolab.geojson(capas, { barrio, huevosMin, huevosMax, ...periodo(consulta) });
  }
}
