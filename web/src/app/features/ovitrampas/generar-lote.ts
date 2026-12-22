import { Component, inject, output, signal } from '@angular/core';
import { descargarArchivo } from '../../core/csv';
import { PanelLateral } from '../../ui/panel-lateral';
import { OvitrampasApi } from './ovitrampas-api';

export const MAXIMO = 100;
export const archivoLote = (id: string) => `aedex-qr-lote-${id.slice(0, 8)}.pdf`;

/** Crea un lote de ovitrampas sin instalar y descarga la hoja con sus QR. */
@Component({
  selector: 'app-generar-lote',
  imports: [PanelLateral],
  template: `
    <app-panel-lateral titulo="Generar etiquetas QR" (cerrar)="cerrar.emit()">
      @if (creado(); as c) {
        <p class="aviso ok" role="status">{{ c.codigos }}</p>
        <p>Imprime la hoja en A4 al 100 %, sin «ajustar a la página». Usa papel adhesivo resistente al agua o plastifícala.</p>
        <p class="suave">Cada ovitrampa queda «Sin instalar» hasta que un técnico escanee su QR en el sitio.</p>
        @if (error()) {
          <p class="aviso error" role="alert">{{ error() }}</p>
        }
        <button type="button" [disabled]="ocupado()" (click)="bajar(c.id)">{{ ocupado() ? 'Descargando…' : 'Descargar PDF otra vez' }}</button>
      } @else {
        <p class="suave">Se crean ovitrampas sin ubicación. El lugar oficial lo fija el teléfono del técnico al escanear el QR.</p>
        <form (submit)="crear($event, cantidad.value, nota.value)" novalidate>
          <div>
            <label for="cantidad">Cantidad (1 a {{ maximo }})</label>
            <input #cantidad id="cantidad" type="number" inputmode="numeric" min="1" [max]="maximo" value="12" [attr.aria-invalid]="!!error()" />
          </div>
          <div>
            <label for="nota">Nota (opcional)</label>
            <input #nota id="nota" maxlength="120" autocomplete="off" placeholder="Barrio o brigada" />
          </div>
          @if (error()) {
            <p class="aviso error" role="alert">{{ error() }}</p>
          }
          <button type="submit" class="principal" [disabled]="ocupado()">{{ ocupado() ? 'Creando…' : 'Crear y descargar PDF' }}</button>
        </form>
      }
    </app-panel-lateral>
  `,
  styles: `
    p { margin: 0; }
    form { display: flex; flex-direction: column; gap: var(--espacio-4); }
    label { display: block; margin-bottom: var(--espacio-2); }
    input { width: 100%; }
  `,
})
export class GenerarLote {
  private readonly api = inject(OvitrampasApi);
  readonly cerrar = output<void>();
  readonly nuevo = output<void>();

  protected readonly maximo = MAXIMO;
  protected readonly ocupado = signal(false);
  protected readonly error = signal('');
  protected readonly creado = signal<{ id: string; codigos: string } | null>(null);
  /** El mismo pedido conserva su id: si la respuesta se perdió, repetirlo no crea otro lote. */
  private pedido = { id: '', cantidad: 0, nota: '' };

  protected async crear(evento: Event, textoCantidad: string, textoNota: string): Promise<void> {
    evento.preventDefault();
    if (this.ocupado()) return;
    const cantidad = Number(textoCantidad);
    const nota = textoNota.trim();
    if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAXIMO) {
      this.error.set(`Escribe un número entero entre 1 y ${MAXIMO}.`);
      return;
    }
    if (!this.pedido.id || this.pedido.cantidad !== cantidad || this.pedido.nota !== nota) {
      this.pedido = { id: crypto.randomUUID(), cantidad, nota };
    }
    this.error.set('');
    this.ocupado.set(true);
    try {
      const lote = await this.api.crearLote({ id: this.pedido.id, cantidad, ...(nota && { nota }) });
      const [primera, ultima] = [lote.trampas[0].nombre, lote.trampas[lote.trampas.length - 1].nombre];
      this.creado.set({ id: lote.id, codigos: primera === ultima ? `Etiqueta creada: ${primera}.` : `Etiquetas creadas: ${primera} a ${ultima}.` });
    } catch {
      this.error.set('No se pudo crear el lote. Vuelve a intentarlo: no se duplicará.');
      return;
    } finally {
      this.ocupado.set(false);
    }
    this.nuevo.emit();
    await this.bajar(this.creado()!.id);
  }

  protected async bajar(id: string): Promise<void> {
    this.error.set('');
    this.ocupado.set(true);
    try {
      descargarArchivo(archivoLote(id), await this.api.pdfLote(id));
    } catch {
      this.error.set('No se pudo descargar el PDF. El lote ya está creado: solo falta la hoja.');
    } finally {
      this.ocupado.set(false);
    }
  }
}
