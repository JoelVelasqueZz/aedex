import { IsIn, IsOptional, IsString, Length } from 'class-validator';
import { EsPunto, Punto } from '../geo';

export const TIPOS = ['OVITRAMPA', 'PUNTO_CRITICO', 'VIVIENDA'];
/** Los que se pueden poner a mano. A SIN_INSTALAR solo se llega generando un lote de QR. */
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

  /** Las ovitrampas no la admiten: se reubican escaneando su QR en el sitio. */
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

  @IsOptional() @IsIn(['SIN_INSTALAR', ...ESTADOS])
  estado?: string;
}
