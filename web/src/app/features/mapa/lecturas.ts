import { Injectable, inject } from '@angular/core';
import { InspeccionesApi } from '../../core/inspecciones-api';
import { OvitrampasApi } from '../ovitrampas/ovitrampas-api';
import { Lapso, Lecturas } from './periodo';

const PAGINA = 100;

/**
 * Qué ovitrampas se leyeron, con o sin huevos: une las inspecciones con el registro de ovitrampas,
 * que es el que sabe el nombre con el que aparecen en el mapa.
 */
@Injectable({ providedIn: 'root' })
export class LecturasApi {
  private readonly inspecciones = inject(InspeccionesApi);
  private readonly ovitrampas = inject(OvitrampasApi);

  async entre(lapso: Lapso): Promise<Lecturas> {
    const filtros = { tipo: 'OVITRAMPA', desde: new Date(lapso.desde).toISOString(), hasta: new Date(lapso.hasta).toISOString(), tamano: PAGINA };
    const [objetos, zonas, primera] = await Promise.all([this.ovitrampas.listar(), this.ovitrampas.zonas(), this.inspecciones.listar(filtros)]);
    const paginas = Math.ceil(primera.total / PAGINA);
    const resto = await Promise.all(Array.from({ length: Math.max(0, paginas - 1) }, (_, i) => this.inspecciones.listar({ ...filtros, pagina: i + 2 })));
    const nombre = new Map(objetos.map((o) => [o.id, o.nombre]));
    const lista = [primera, ...resto].flatMap(({ items }) =>
      items.flatMap((x) => {
        const suyo = nombre.get(x.objeto_id);
        return suyo ? [{ nombre: suyo, fecha: Date.parse(x.timestamp), huevos: x.formulario.huevos }] : [];
      }),
    );
    const zona = new Map(zonas.map((z) => [z.id, z]));
    const activas = objetos.flatMap((o) => {
      const suya = zona.get(o.zona_id ?? '');
      return o.estado === 'ACTIVO' && o.ubicacion && suya ? [{ nombre: o.nombre, lugar: o.ubicacion.coordinates, zona: suya.nombre, canton: suya.parroquia ?? '' }] : [];
    });
    return { ...lapso, lista, conocidas: new Set(nombre.values()), activas };
  }
}
