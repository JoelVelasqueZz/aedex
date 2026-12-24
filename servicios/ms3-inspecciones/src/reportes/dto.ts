import { Type } from 'class-transformer';
import { IsBoolean, IsDefined, IsIn, IsInt, IsNumber, IsObject, IsOptional, IsUUID, Matches, Max, Min, ValidateNested } from 'class-validator';
import {
  CANTONES, Canton, ESTADOS_REPORTE, ESTADOS_REVISION, EstadoReporte, EstadoRevision, MOTIVOS, TIPOS_CRIADERO, TipoCriadero,
} from '../dominio';
import { CODIGO_PARROQUIA } from '../parroquias/parroquias.service';
import { VERSION } from './contenido';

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

  /** Opcional. Se elige en una lista; sin GPS. */
  @IsOptional() @IsIn(CANTONES)
  canton?: Canton;

  /** Opcional. false = «No publicar mi foto»: no la oculta a quien revisa. */
  @IsOptional() @IsBoolean()
  publicar_foto?: boolean;

  /** Opcional (ausente = false). true cuando la ubicación no vino del GPS: última conocida o centro del cantón. */
  @IsOptional() @IsBoolean()
  ubicacion_aproximada?: boolean;
}

export class EdicionReporteDto extends ReemplazoReporteDto {
  /** Opcional (las apps anteriores no la envían): la `version` que la persona estaba editando. */
  @IsOptional() @Matches(VERSION)
  version?: string;
}

export class NuevoReporteDto extends ReemplazoReporteDto {
  /** Lo genera la app: así un reenvío desde la cola no duplica el reporte. */
  @IsUUID()
  id: string;
}

/** Cambio de estado de un reporte por supervisión. El estado esperado evita pisar a otra persona. */
export class CambioRevisionDto {
  @IsIn(ESTADOS_REVISION)
  estado_esperado: EstadoRevision;

  @IsIn(ESTADOS_REVISION)
  estado: EstadoRevision;

  /** Solo de la lista; no hay texto libre. Obligatorio salvo en RECIBIDO y EN_REVISION. */
  @IsOptional() @IsIn(MOTIVOS)
  motivo?: string;

  /** Opcional (las apps anteriores no la envían): la `version` que quien revisa estaba viendo. */
  @IsOptional() @Matches(VERSION)
  version?: string;
}

/** Filtros de la bandeja de revisión. */
export class FiltrosRevisionDto {
  @IsOptional() @IsIn(ESTADOS_REPORTE)
  estado?: EstadoReporte;

  @IsOptional() @IsIn(CANTONES)
  canton?: Canton;

  @IsOptional() @IsIn(TIPOS_CRIADERO)
  tipo?: TipoCriadero;

  /** Por la ubicación del reporte, con $geoWithin; sin los de ubicación aproximada. */
  @IsOptional() @Matches(CODIGO_PARROQUIA)
  parroquia?: string;

  /** Cursor: solo lo anterior a esta fecha (ISO 8601), para pasar a la página siguiente. */
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/)
  antes?: string;

  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100)
  limite?: number;
}
