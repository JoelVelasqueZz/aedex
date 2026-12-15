import { IsBoolean, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';

export class CrearEtiquetaDto {
  @IsIn(['NFC', 'QR'])
  canal: string;
}

export class ActualizarEtiquetaDto {
  @IsOptional() @IsString() @Length(1, 64)
  uid_fisico?: string;

  @IsOptional() @IsBoolean()
  bloqueada?: boolean;

  @IsOptional() @IsBoolean()
  activa?: boolean;
}

export class VerificarDto {
  @IsUUID()
  objeto_id: string;

  @IsString() @Length(1, 64)
  firma: string;
}
