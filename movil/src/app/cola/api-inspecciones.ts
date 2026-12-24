import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { firstValueFrom, timeout } from 'rxjs';
import { ApiReportes } from '../ciudadano/api-reportes';
import { DatosReporte, Reporte, aproximar } from '../ciudadano/reporte';
import { urlApi } from '../core/api';
import { ApiInstalacion } from '../instalacion/api-instalacion';
import { Pendiente, esInstalacion, esReporte, fotosDe } from './cola';

/** El reporte ya había llegado y el cambio hecho en el teléfono no se admitió. */
export class CambioNoGuardado extends Error {
  constructor(readonly causa: HttpErrorResponse) {
    super('El cambio no se guardó');
  }
}

/** ¿Lo guardado en el servidor difiere de lo que hay en el teléfono? */
const difiere = (local: DatosReporte, servidor: Reporte): boolean => {
  const aqui = aproximar(local.ubicacion);
  return (
    local.tipo_criadero !== servidor.tipo_criadero ||
    aqui.lat !== servidor.ubicacion.lat ||
    aqui.lng !== servidor.ubicacion.lng ||
    (!!local.canton && local.canton !== servidor.canton) ||
    (local.publicar_foto === false) !== (servidor.publicar_foto === false) ||
    !!local.ubicacion_aproximada !== !!servidor.ubicacion_aproximada
  );
};

@Injectable({ providedIn: 'root' })
export class ApiInspecciones {
  private readonly http = inject(HttpClient);
  private readonly instalaciones = inject(ApiInstalacion);
  private readonly reportes = inject(ApiReportes);

  /** 201 (nueva) y 200 (ya estaba) son ambos éxito. */
  async enviar(p: Pendiente): Promise<void> {
    if (esInstalacion(p.datos)) {
      await this.instalaciones.instalar(p.datos);
      return;
    }
    const cuerpo = new FormData();
    cuerpo.append('datos', JSON.stringify(p.datos));
    const reporte = esReporte(p.datos);
    for (const [i, foto] of fotosDe(p).entries()) {
      const extension = foto.tipo.split('/')[1];
      cuerpo.append(reporte ? 'foto' : 'fotos', new Blob([foto.bytes], { type: foto.tipo }), `foto${i + 1}.${extension}`);
    }
    const guardado = await firstValueFrom(
      this.http.post(`${urlApi()}/api/inspecciones${reporte ? '/reportes' : ''}`, cuerpo).pipe(timeout(30_000)),
    );
    // Si un envío anterior llegó sin respuesta, el reenvío devuelve aquella copia: se le pasa el cambio
    if (p.editado && esReporte(p.datos)) await this.ponerAlDia(p, p.datos, guardado as Reporte);
  }

  private async ponerAlDia(p: Pendiente, datos: DatosReporte, servidor: Reporte): Promise<void> {
    try {
      if (difiere(datos, servidor)) {
        await this.reportes.corregir(servidor.id, {
          tipo_criadero: datos.tipo_criadero,
          ubicacion: aproximar(datos.ubicacion),
          ...(datos.canton && { canton: datos.canton }),
          publicar_foto: datos.publicar_foto !== false,
          ...(datos.ubicacion_aproximada && { ubicacion_aproximada: true }),
          ...(servidor.version && { version: servidor.version }),
        });
      }
      if (servidor.tiene_foto && !fotosDe(p).length) await this.reportes.quitarFoto(servidor.id);
    } catch (e) {
      if (e instanceof HttpErrorResponse && e.status === 409) throw new CambioNoGuardado(e);
      throw e;
    }
  }
}
