import { Injectable, inject, signal } from '@angular/core';
import { CANTONES } from '../config/cantones';
import { Preferencias } from './preferencias';

const buscar = (id: string) => CANTONES.find((c) => c.id === id) ?? CANTONES[0];

/** Cantón elegido en la barra; empieza en el de Ajustes. */
@Injectable({ providedIn: 'root' })
export class Canton {
  private readonly elegido = signal(buscar(inject(Preferencias).valor().canton));
  readonly actual = this.elegido.asReadonly();

  elegir(id: string): void {
    this.elegido.set(buscar(id));
  }
}
