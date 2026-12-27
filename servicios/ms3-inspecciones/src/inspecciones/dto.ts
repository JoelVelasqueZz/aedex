import { Type } from 'class-transformer';
import {
  IsBoolean, IsIn, IsInt, IsISO8601, IsNumber, IsObject, IsOptional, IsString, IsUUID, Length, Matches, Max, MaxLength, Min,
  ValidateNested,
} from 'class-validator';
import { CANALES, CODIGO_PARROQUIA, ESTADOS_AGUA, TIPOS } from '../dominio';

export class GpsDto {
  @IsNumber() @Min(-90) @Max(90)
  lat: number;

  @IsNumber() @Min(-180) @Max(180)
  lng: number;

  @IsOptional() @IsNumber() @Min(0)
  precision?: number;
}

export class FormularioDto {
  @IsIn(ESTADOS_AGUA)
  estado: string;

  @IsInt() @Min(0) @Max(100_000)
  huevos: number;

  @IsOptional() @IsString() @MaxLength(1000)
  observaciones?: string;
}

/** Contenido del campo `datos` del multipart. */
export class NuevaInspeccionDto {
  /** UUID generado en el teléfono: reenviar el mismo no duplica. */
  @IsUUID()
  id: string;

  @IsUUID()
  objeto_id: string;

  /** Obligatoria salvo en el canal MANUAL. */
  @IsOptional() @IsString() @Length(1, 64)
  firma?: string;

  @IsIn(CANALES)
  canal: string;

  @IsISO8601()
  timestamp: string;

  @IsObject() @ValidateNested() @Type(() => GpsDto)
  gps: GpsDto;

  @IsObject() @ValidateNested() @Type(() => FormularioDto)
  formulario: FormularioDto;

  @IsOptional() @IsBoolean()
  capturada_offline?: boolean;
}

export class TamanoFotoDto {
  /** La miniatura en lugar de la foto completa. */
  @IsOptional() @IsIn(['true'])
  mini?: 'true';
}

export class FiltrosInspeccionDto {
  /** Solo las de quien pregunta. */
  @IsOptional() @IsIn(['true'])
  mias?: 'true';

  /** Se aceptan para ignorarlos: de quién son las inspecciones lo decide el token. */
  @IsOptional()
  tecnico_id?: unknown;

  @IsOptional()
  tecnico?: unknown;

  @IsOptional()
  usuario_id?: unknown;

  @IsOptional()
  sub?: unknown;

  @IsOptional() @IsUUID()
  objeto_id?: string;

  /** Solo las que tienen alguna foto. */
  @IsOptional() @IsIn(['true'])
  con_foto?: 'true';

  @IsOptional() @IsString()
  zona_id?: string;

  @IsOptional() @IsIn(TIPOS)
  tipo?: string;

  /** La parroquia de su ovitrampa: oficial, o `u…` para una urbana. */
  @IsOptional() @Matches(CODIGO_PARROQUIA)
  parroquia?: string;

  /** Fecha de la inspección: desde (incluida) y hasta (excluida). */
  @IsOptional() @IsISO8601()
  desde?: string;

  @IsOptional() @IsISO8601()
  hasta?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100_000)
  pagina?: number;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  tamano?: number;
}
