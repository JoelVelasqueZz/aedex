import { IsInt, IsOptional, IsString, IsUUID, Length, Max, Min } from 'class-validator';

export class CrearLoteDto {
  /** UUID que genera el panel: repetir la petición no imprime el doble. */
  @IsUUID()
  id: string;

  @IsInt() @Min(1) @Max(100)
  cantidad: number;

  @IsOptional() @IsString() @Length(1, 120)
  nota?: string;
}
