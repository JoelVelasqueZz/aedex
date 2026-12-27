import { BadRequestException, Injectable } from '@nestjs/common';
import { Asignacion } from '../dominio';
import { AuditoriaService } from '../inspecciones/auditoria';
import { BaseDatos } from '../mongo/base-datos';
import { ParroquiasService } from '../parroquias/parroquias.service';

export const ASIGNACIONES = 'asignaciones';
const salida = ({ _id, ...resto }: Asignacion) => ({ tecnico_id: _id, ...resto });

@Injectable()
export class AsignacionesService {
  constructor(
    private readonly bd: BaseDatos,
    private readonly parroquias: ParroquiasService,
    private readonly auditoria: AuditoriaService,
  ) {}

  private get asignaciones() {
    return this.bd.db.collection<Asignacion>(ASIGNACIONES);
  }

  async listar() {
    return (await this.asignaciones.find().sort({ _id: 1 }).toArray()).map(salida);
  }

  /** Lo que el técnico necesita: sin quién ni cuándo. */
  async de(tecnicoId: number) {
    return { parroquias: (await this.asignaciones.findOne({ _id: tecnicoId }))?.parroquias ?? [] };
  }

  async asignar(tecnicoId: number, parroquias: string[], quien: number) {
    const malas = await this.parroquias.desconocidas(parroquias);
    if (malas.length) throw new BadRequestException(`No existe la parroquia ${malas.join(', ')}`);
    // La lista vacía también se guarda: es una decisión, y la carga inicial no la pisa
    const nueva = { parroquias, asignado_por: quien, actualizado_en: new Date() };
    const antes = await this.asignaciones.findOneAndUpdate({ _id: tecnicoId }, { $set: nueva }, { upsert: true, returnDocument: 'before' });
    await this.auditoria.registrar({
      accion: 'asignacion.cambiada',
      usuario_id: quien,
      detalle: { tecnico_id: tecnicoId, antes: antes?.parroquias ?? [], parroquias },
    });
    return salida({ _id: tecnicoId, ...nueva });
  }
}
