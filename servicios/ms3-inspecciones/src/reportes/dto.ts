import { Type } from 'class-transformer';
import { IsDefined, IsIn, IsNumber, IsObject, IsUUID, Max, Min, ValidateNested } from 'class-validator';
import { TIPOS_CRIADERO, TipoCriadero } from '../dominio';

class UbicacionDto {
  @IsNumber() @Min(-90) @Max(90)
  lat: number;

  @IsNumber() @Min(-180) @Max(180)
  lng: number;
}

/** Lo que su autor puede cambiar: PUT reemplaza todo, así que ambos son obligatorios. */
export class ReemplazoReporteDto {
  @IsIn(TIPOS_CRIADERO)
  tipo_criadero: TipoCriadero;

  @IsDefined() @IsObject() @ValidateNested() @Type(() => UbicacionDto)
  ubicacion: UbicacionDto;
}

export class NuevoReporteDto extends ReemplazoReporteDto {
  /** Lo genera la app: así un reenvío desde la cola no duplica el reporte. */
  @IsUUID()
  id: string;
}
