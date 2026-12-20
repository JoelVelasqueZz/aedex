import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SEVERIDADES, Severidad } from './reglas';

export class FiltrosAlertasDto {
  @IsOptional() @IsIn(SEVERIDADES)
  severidad?: Severidad;

  /** Una zona o varias separadas por comas (las de un cantón). */
  @IsOptional() @IsString() @MaxLength(2000)
  zona_id?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000)
  pagina?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  tamano?: number;
}
