import { IsOptional, IsString, Length, Matches } from 'class-validator';
import { EsPoligono, Poligono } from '../geo';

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
