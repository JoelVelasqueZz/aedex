import { Injectable, inject } from '@angular/core';
import { Simulado } from './simulado';
import { Trampas } from './trampas';
import { NombresZona, SIMULADO, Zonas, nombreClaro, nombreZona } from './zonas';

/** Cómo se lee una ovitrampa: el lugar y, debajo, su código. Sin lugar que decir, solo el código. */
export interface Rotulo {
  nombre: string;
  codigo: string;
}

/**
 * Pone nombre legible a un código («SIM-…-001» → «Marcabelí Centro, ovitrampa 1») con la ruta y las zonas
 * guardadas en el teléfono, así que sirve sin señal. Solo para mostrar: lo guardado y lo enviado no cambian.
 */
@Injectable({ providedIn: 'root' })
export class Nombres {
  private readonly trampas = inject(Trampas);
  private readonly zonas = inject(Zonas);
  private readonly simulado = inject(Simulado);

  async leer(): Promise<(codigo: string) => Rotulo> {
    const [lista, zonas] = await Promise.all([this.trampas.conocidas(), this.zonas.guardadas()]);
    const zonaDe = new Map(lista.flatMap((t) => (t.nombre ? [[t.nombre, t.zona_id] as const] : [])));
    return (codigo) => this.rotular(codigo, zonas, zonaDe.get(codigo));
  }

  /** De una ovitrampa ya encontrada en la ruta. */
  async de(codigo: string, zona?: string): Promise<Rotulo> {
    return this.rotular(codigo, await this.zonas.guardadas(), zona);
  }

  private rotular(codigo: string, zonas: NombresZona, zona?: string): Rotulo {
    const nombre = zona && zonas[zona] ? nombreClaro(codigo, nombreZona(zonas, zona).replace(SIMULADO, '')) : codigo;
    const visible = this.simulado.codigo(codigo);
    return nombre === codigo ? { nombre: visible, codigo: '' } : { nombre, codigo: visible };
  }
}
