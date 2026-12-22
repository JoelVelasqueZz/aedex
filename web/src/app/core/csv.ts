/** Comillas si hace falta, y apóstrofo ante lo que una hoja de cálculo tomaría como fórmula. */
export function celda(valor: string | number): string {
  let t = String(valor);
  if (typeof valor === 'string' && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
  return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
}

/** Filas separadas por punto y coma, con BOM para que Excel lo lea como UTF-8. */
export function csv(filas: (string | number)[][]): string {
  return '﻿' + filas.map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';
}

export const csvTabla = (cabecera: string[], filas: (string | number)[][], simulado: boolean) =>
  csv([...(simulado ? [['DATOS SIMULADOS']] : []), cabecera, ...filas]);

/** En un objeto para poder sustituirlo en las pruebas. */
export const descargas = {
  guardar(nombre: string, contenido: string, tipo = 'text/csv;charset=utf-8'): void {
    this.archivo(nombre, new Blob([contenido], { type: tipo }));
  },
  archivo(nombre: string, contenido: Blob): void {
    const url = URL.createObjectURL(contenido);
    const a = document.createElement('a');
    a.href = url;
    a.download = nombre;
    a.click();
    URL.revokeObjectURL(url);
  },
};

export const descargar = (nombre: string, contenido: string, tipo?: string) => descargas.guardar(nombre, contenido, tipo);
export const descargarArchivo = (nombre: string, contenido: Blob) => descargas.archivo(nombre, contenido);
