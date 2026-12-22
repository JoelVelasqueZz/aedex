import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsDefined,
  IsISO8601,
  IsNumber,
  IsPositive,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class GpsDto {
  @IsNumber() @Min(-90) @Max(90)
  lat: number;

  @IsNumber() @Min(-180) @Max(180)
  lng: number;

  /** En metros. Android informa 0 cuando no la conoce, así que 0 no vale. */
  @IsNumber() @IsPositive()
  precision: number;
}

/** El usuario no viene aquí: sale del token. */
export class EscaneoDto {
  /** UUID que genera el teléfono: repetir el envío no repite el movimiento. */
  @IsUUID()
  id: string;

  @IsString() @Length(1, 64)
  firma: string;

  @IsDefined() @ValidateNested() @Type(() => GpsDto)
  gps: GpsDto;

  @IsISO8601({ strict: true })
  @Matches(/(Z|[+-]\d{2}:\d{2})$/, { message: 'capturado_en necesita zona horaria' })
  capturado_en: string;

  @IsBoolean()
  capturado_offline: boolean;
}
