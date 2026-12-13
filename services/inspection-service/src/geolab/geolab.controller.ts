import { Controller, Get, Param, Query } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsLatitude, IsLongitude, IsNumber, IsOptional, Max, Min } from 'class-validator';
import { LECTURA, Roles } from '../auth/roles';
import { envolver } from './geojson';
import { GeolabService } from './geolab.service';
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

export class GeojsonDto {
  @Transform(({ value }) => String(value).split(','))
  @IsIn(CAPAS, { each: true })
  capas: Capa[] = [...CAPAS];
}

/** Solo lectura. Datos SIMULADOS de la base vectortrack_geolab. */
@Controller('api/geolab')
@Roles(...LECTURA)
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
  async intervencion(@Query() { radio }: IntervencionDto) {
    return envolver(await this.geolab.intervencion(radio));
  }

  @Get('barrios/densidad')
  async densidad() {
    return envolver(await this.geolab.densidad());
  }

  @Get('barrios/en-punto')
  async barrioEnPunto(@Query() { lng, lat }: PuntoDto) {
    return envolver(await this.geolab.barrioEnPunto(lng, lat));
  }

  @Get('geojson')
  geojson(@Query() { capas }: GeojsonDto) {
    return this.geolab.geojson(capas);
  }
}
