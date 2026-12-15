import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { EsPunto, Punto } from '../geo';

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
