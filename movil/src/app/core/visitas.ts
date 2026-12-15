import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

interface Registro {
  dia: string;
  /** id de inspección → id de trampa, para poder deshacer una descartada. */
  inspecciones: Record<string, string>;
}

/** Trampas inspeccionadas hoy en este teléfono. No se sincroniza con el servidor. */
@Injectable({ providedIn: 'root' })
export class Visitas {
  private turno: Promise<unknown> = Promise.resolve();

  async deHoy(usuario: string, ahora = new Date()): Promise<Set<string>> {
    await this.turno;
    return new Set(Object.values((await this.leer(usuario, ahora)).inspecciones));
  }

  registrar(usuario: string, inspeccion: string, objetoId: string, ahora = new Date()): Promise<void> {
    return this.cambiar(usuario, ahora, (r) => (r[inspeccion] = objetoId.toLowerCase()));
  }

  quitar(usuario: string, inspeccion: string, ahora = new Date()): Promise<void> {
    return this.cambiar(usuario, ahora, (r) => delete r[inspeccion]);
  }

  /** Las escrituras van una detrás de otra para que no se pisen. */
  private cambiar(usuario: string, ahora: Date, cambio: (r: Registro['inspecciones']) => unknown): Promise<void> {
    const paso = this.turno.then(async () => {
      const registro = await this.leer(usuario, ahora);
      cambio(registro.inspecciones);
      await Preferences.set({ key: `visitas:${usuario}`, value: JSON.stringify(registro) });
    });
    this.turno = paso.catch(() => undefined);
    return paso;
  }

  private async leer(usuario: string, ahora: Date): Promise<Registro> {
    const dia = ahora.toDateString();
    const { value } = await Preferences.get({ key: `visitas:${usuario}` });
    const guardado: Registro | null = value ? JSON.parse(value) : null;
    return guardado?.dia === dia ? guardado : { dia, inspecciones: {} };
  }
}
