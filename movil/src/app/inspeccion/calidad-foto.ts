/** Normal: 1280 px y calidad 0,7. Ahorro: 1024 px y calidad 0,55, para gastar menos datos. */
export const CALIDADES = { normal: { lado: 1280, calidad: 0.7 }, ahorro: { lado: 1024, calidad: 0.55 } } as const;

let actual: (typeof CALIDADES)[keyof typeof CALIDADES] = CALIDADES.normal;

export function usarCalidadFoto(c: keyof typeof CALIDADES): void {
  actual = CALIDADES[c];
}

export const calidadActual = () => actual;
